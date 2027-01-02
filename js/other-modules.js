/* ============================================================================
   MA PRO - Overview, Suppliers (Full CRUD + Clear Data + CSV Import + Print),
   Custody V2 (Split Income/Expense Columns + Period Statement + Per-Person PIN
   + Full Categories & Custodians CRUD), and Settings (CRC-Backup Compatible)
   ============================================================================ */

(function (global) {
  'use strict';

  const U = () => global.CrcUtils;
  const R = () => global.CrcRepEngine;
  const P = () => global.CrcPrint;

  // Deterministic lightweight hash for local convenience PIN locking
  function hashPin(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return `pin_${(h >>> 0).toString(16)}`;
  }

  // ---------- Exact Supplier Aggregation ----------
  function computeSuppliers(state, fromDate = '', toDate = '') {
    const map = new Map();
    (state.suppliers.operations || []).forEach(op => {
      if (fromDate && op.date && op.date < fromDate) return;
      if (toDate && op.date && op.date > toDate) return;
      const name = U().cleanDisplay(op.supplier) || 'غير محدد';
      const key = U().normalizeArabic(name);
      if (!map.has(key)) map.set(key, { key, name, ops: 0, debitM: 0, paidM: 0, lastDate: '' });
      const s = map.get(key);
      s.ops++;
      if (op.type === 'paid') s.paidM += U().toMinor(op.amount);
      else s.debitM += U().toMinor(op.amount);
      if (op.date && (!s.lastDate || op.date > s.lastDate)) s.lastDate = op.date;
    });
    return Array.from(map.values()).map(s => ({
      key: s.key,
      name: s.name,
      ops: s.ops,
      debit: U().fromMinor(s.debitM),
      paid: U().fromMinor(s.paidM),
      remaining: U().fromMinor(s.debitM - s.paidM),
      lastDate: s.lastDate
    })).sort((a, b) => b.remaining - a.remaining);
  }

  function computeCustodySummary(state) {
    const custs = state.custody.custodians || [];
    const txs = state.custody.transactions || [];
    let openM = 0, incM = 0, expM = 0;
    const byCust = custs.map(c => {
      let cInc = 0, cExp = 0;
      txs.filter(t => t.custodianId === c.id).forEach(t => {
        if (t.type === 'income') cInc += U().toMinor(t.amount);
        else cExp += U().toMinor(t.amount);
      });
      const oM = U().toMinor(c.openingBalance || 0);
      openM += oM; incM += cInc; expM += cExp;
      return { ...c, income: U().fromMinor(cInc), expense: U().fromMinor(cExp), balance: U().fromMinor(oM + cInc - cExp) };
    });
    return {
      opening: U().fromMinor(openM),
      income: U().fromMinor(incM),
      expense: U().fromMinor(expM),
      balance: U().fromMinor(openM + incM - expM),
      byCust
    };
  }

  // ---------- 1. OVERVIEW ----------
  function renderOverview(container, ctx) {
    const state = ctx.getState();
    const cur = state.company.currency || 'ر.س';
    const an = R().computeFullAnalytics(state.sales, state.sales.invoices, state.sales.quotations);
    const sm = an.summary;
    const audit = R().auditSalesData(state.sales);
    const sups = computeSuppliers(state);
    const supDebtM = sups.filter(s => s.remaining > 0.01).reduce((a, s) => a + U().toMinor(s.remaining), 0);
    const supPaidM = sups.reduce((a, s) => a + U().toMinor(s.paid), 0);
    const cus = computeCustodySummary(state);

    container.innerHTML = `
      ${audit.dupReps.totalSuggestions > 0 ? `
        <div class="alert alert-warning flex-between flex-wrap gap-8">
          <div>
            <strong>✦ تنبيه ذكي:</strong> تم رصد <strong>${audit.dupReps.totalSuggestions} مجموعات أسماء مناديب مكررة أو متشابهة</strong>. ادمجها الآن لتحصل على تقارير أدق 100%!
          </div>
          <button type="button" class="btn btn-gold btn-sm" data-goto="sales-merge">دمج الأسماء الآن ←</button>
        </div>
      ` : ''}

      <div class="card">
        <div class="card-header">
          <div class="card-title">ملخص المبيعات والمناديب وعروض الأسعار</div>
          <div class="toolbar-group">
            <button type="button" class="btn btn-secondary btn-sm" data-goto="sales-search">🔍 بحث المندوب والشركات</button>
            <button type="button" class="btn btn-secondary btn-sm" data-goto="sales-reps">تقرير المناديب</button>
            <button type="button" class="btn btn-primary btn-sm" data-goto="sales-dash">لوحة المبيعات</button>
          </div>
        </div>
        <div class="card-body">
          <div class="kpi-grid" style="margin-bottom:0;">
            <div class="kpi-card accent-navy"><div class="kpi-label">صافي المبيعات</div><div class="kpi-value">${U().fmtMoney(sm.netSales, cur)}</div><div class="kpi-sub"><span>${sm.invoiceCount} فاتورة</span></div></div>
            <div class="kpi-card accent-emerald"><div class="kpi-label">إجمالي المحصل</div><div class="kpi-value text-success">${U().fmtMoney(sm.totalPaid, cur)}</div><div class="kpi-sub"><span>${U().fmtPct(sm.collectionRate)}</span></div></div>
            <div class="kpi-card accent-crimson"><div class="kpi-label">المستحق على العملاء</div><div class="kpi-value text-danger">${U().fmtMoney(sm.totalRemaining, cur)}</div><div class="kpi-sub"><span>متأخر: ${U().fmtNum(sm.overdueAmount)}</span></div></div>
            <div class="kpi-card accent-gold"><div class="kpi-label">عروض الأسعار</div><div class="kpi-value">${sm.quoteCount}</div><div class="kpi-sub"><span>تحويل مباشر: ${U().fmtPct(sm.qtDirectConvRate)}</span></div></div>
          </div>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-header"><div class="card-title">ملخص الموردين</div><button type="button" class="btn btn-secondary btn-sm" data-goto="suppliers">عرض التفاصيل</button></div>
          <div class="card-body">
            <div class="kpi-grid" style="margin-bottom:0;">
              <div class="kpi-card accent-navy"><div class="kpi-label">عدد الموردين</div><div class="kpi-value">${sups.length}</div></div>
              <div class="kpi-card accent-emerald"><div class="kpi-label">المسدد للموردين</div><div class="kpi-value text-success">${U().fmtMoney(U().fromMinor(supPaidM), cur)}</div></div>
              <div class="kpi-card accent-crimson"><div class="kpi-label">المديونية المستحقة</div><div class="kpi-value text-danger">${U().fmtMoney(U().fromMinor(supDebtM), cur)}</div></div>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><div class="card-title">ملخص العهد النقدية</div><button type="button" class="btn btn-secondary btn-sm" data-goto="custody">فتح العهدة</button></div>
          <div class="card-body">
            <div class="kpi-grid" style="margin-bottom:0;">
              <div class="kpi-card accent-teal"><div class="kpi-label">الرصيد المتاح</div><div class="kpi-value text-teal">${U().fmtMoney(cus.balance, cur)}</div></div>
              <div class="kpi-card accent-emerald"><div class="kpi-label">الإيرادات والتغذية</div><div class="kpi-value text-success">${U().fmtMoney(cus.income, cur)}</div></div>
              <div class="kpi-card accent-crimson"><div class="kpi-label">المصروفات</div><div class="kpi-value text-danger">${U().fmtMoney(cus.expense, cur)}</div></div>
            </div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><div class="card-title">المخطط الشهري للمبيعات والتحصيل وعروض الأسعار</div></div>
        <div class="card-body">${global.CrcCharts.renderMonthlyChart(an.monthlyTrend)}</div>
      </div>
    `;
    container.querySelectorAll('[data-goto]').forEach(b => b.addEventListener('click', () => ctx.navigate(b.dataset.goto)));
  }

  // ---------- 2. SUPPLIERS (FULL CRUD + CLEAR DATA + CSV IMPORT + FILTERED REPORT) ----------
  function renderSuppliers(container, ctx) {
    const state = ctx.getState();
    const cur = state.company.currency || 'ر.س';
    const tab = ctx.ui.supTab || 'list';
    const supQ = U().normalizeArabic(ctx.ui.supSearch || '');
    const supStatus = ctx.ui.supStatus || 'all';
    const supFrom = ctx.ui.supFrom || '';
    const supTo = ctx.ui.supTo || '';
    if (!Array.isArray(ctx.ui.supSelectedKeys)) ctx.ui.supSelectedKeys = [];

    const allSups = computeSuppliers(state, supFrom, supTo);
    const filteredSups = allSups
      .filter(s => !supQ || U().normalizeArabic(s.name).includes(supQ))
      .filter(s => supStatus === 'all' ? true : supStatus === 'debt' ? s.remaining > 0.01 : s.remaining <= 0.01);

    const ops = [...(state.suppliers.operations || [])]
      .filter(o => !supFrom || !o.date || o.date >= supFrom)
      .filter(o => !supTo || !o.date || o.date <= supTo)
      .filter(o => !supQ || U().normalizeArabic(o.supplier).includes(supQ) || U().normalizeArabic(o.ref || '').includes(supQ))
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    const totDebitM = filteredSups.reduce((a, s) => a + U().toMinor(s.debit), 0);
    const totPaidM = filteredSups.reduce((a, s) => a + U().toMinor(s.paid), 0);
    const totDebtOnlyM = filteredSups.filter(s => s.remaining > 0.01).reduce((a, s) => a + U().toMinor(s.remaining), 0);
    const pendingSup = ctx.ui.pendingSupCsv;

    container.innerHTML = `
      <div class="tabs">
        <button type="button" class="tab-btn ${tab === 'list' ? 'active' : ''}" data-sup-tab="list">أرصدة وتقرير الموردين (${allSups.length})</button>
        <button type="button" class="tab-btn ${tab === 'ops' ? 'active' : ''}" data-sup-tab="ops">سجل العمليات (${state.suppliers.operations.length})</button>
        <button type="button" class="tab-btn ${tab === 'import' ? 'active' : ''}" data-sup-tab="import">استيراد ملف CSV للموردين</button>
      </div>

      ${tab === 'import' ? `
        <div class="card">
          <div class="card-header">
            <div>
              <div class="card-title">استيراد ملف CSV لحركات الموردين وعمل تقرير فوري</div>
              <div class="card-subtitle">يدعم العربية (UTF-8 / Windows-1256)، وتنسيق عمودين (مدين/دائن) أو عمود واحد (المبلغ + النوع) — مع خيار مسح البيانات القديمة لمنع التكرار</div>
            </div>
            <div class="toolbar-group">
              <button type="button" class="btn btn-danger-soft btn-sm" id="sup-clear-all-imp">مسح بيانات الموردين الحالية</button>
              <button type="button" class="btn btn-secondary btn-sm" id="sup-dl-tpl">تحميل نموذج CSV جاهز</button>
            </div>
          </div>
          <div class="card-body">
            <div class="form-grid-3 mb-12">
              <div class="form-group">
                <label class="form-label">وضع الاستيراد</label>
                <select id="sup-imp-mode" class="form-control">
                  <option value="replace" selected>مسح القديم واستيراد الجديد بالكامل (يمنع التكرار)</option>
                  <option value="append">إضافة على العمليات الحالية</option>
                </select>
              </div>
              <div class="form-group">
                <label class="form-label">تنسيق الأعمدة في الملف</label>
                <select id="sup-imp-fmt" class="form-control">
                  <option value="auto" ${(!pendingSup || pendingSup.fmt === 'auto') ? 'selected' : ''}>كشف تلقائي</option>
                  <option value="dual" ${pendingSup?.fmt === 'dual' ? 'selected' : ''}>عمودان منفصلان (مدين / دائن)</option>
                  <option value="single" ${pendingSup?.fmt === 'single' ? 'selected' : ''}>عمود واحد (المبلغ + النوع)</option>
                </select>
              </div>
              <div class="form-group">
                <label class="form-label">اختر ملف CSV للموردين</label>
                <input type="file" id="sup-imp-file" accept=".csv,.txt" class="form-control" />
              </div>
            </div>

            ${pendingSup ? `
              <div class="alert alert-info">تمت قراءة <strong>${U().esc(pendingSup.fileName)}</strong> (${pendingSup.encoding}) — عدد الصفوف: <strong>${pendingSup.rows.length}</strong>. راجع ربط الأعمدة:</div>
              <div class="form-grid-4 mb-12">
                ${pendingSup.fields.map(fl => `
                  <div class="form-group">
                    <label class="form-label">${U().esc(fl.label)}</label>
                    <select class="form-control input-sm sup-imp-map" data-field="${fl.key}">
                      <option value="-1">-- تجاهل --</option>
                      ${pendingSup.headers.map((h, i) => `<option value="${i}" ${pendingSup.mapping[fl.key] === i ? 'selected' : ''}>${U().esc(h)}</option>`).join('')}
                    </select>
                  </div>
                `).join('')}
              </div>
              <div class="table-wrap mb-12" style="max-height:220px;overflow-y:auto;border:1px solid var(--border);border-radius:8px;">
                <table class="data-table">
                  <thead><tr>${pendingSup.headers.map(h => `<th>${U().esc(h)}</th>`).join('')}</tr></thead>
                  <tbody>${pendingSup.rows.slice(0, 6).map(r => `<tr>${pendingSup.headers.map((_, i) => `<td>${U().esc(r[i] || '')}</td>`).join('')}</tr>`).join('')}</tbody>
                </table>
              </div>
              <div class="flex-between flex-wrap gap-8">
                <span class="fs-xs text-muted">سيتم تجاهل صفوف الإجماليات والصفوف الفارغة تلقائيًا.</span>
                <button type="button" class="btn btn-primary" id="sup-imp-confirm">تأكيد الاستيراد وإنشاء التقرير</button>
              </div>
            ` : '<div class="empty-state">ارفع ملف CSV للموردين من Excel أو برنامجك المحاسبي لتحويله فورًا إلى تقرير أرصدة ومديونيات قابل للطباعة.</div>'}
          </div>
        </div>
      ` : `
        <div class="card mb-12">
          <div class="card-body" style="padding:12px 14px;">
            <div class="toolbar" style="margin-bottom:0;">
              <div class="toolbar-group">
                <input type="search" id="sup-search" class="form-control input-sm" style="min-width:210px;" placeholder="اكتب اسم المورد أو المرجع..." value="${U().esc(ctx.ui.supSearch || '')}" autocomplete="off" />
                <select id="sup-status" class="form-control input-sm" style="width:140px;">
                  <option value="all" ${supStatus === 'all' ? 'selected' : ''}>كل الموردين</option>
                  <option value="debt" ${supStatus === 'debt' ? 'selected' : ''}>عليهم مديونية فقط</option>
                  <option value="settled" ${supStatus === 'settled' ? 'selected' : ''}>مسدد بالكامل</option>
                </select>
                <input type="date" id="sup-from" class="form-control input-sm" style="width:136px;" value="${U().esc(supFrom)}" title="من تاريخ" />
                <input type="date" id="sup-to" class="form-control input-sm" style="width:136px;" value="${U().esc(supTo)}" title="إلى تاريخ" />
              </div>
              <div class="toolbar-group">
                <button type="button" class="btn btn-danger-soft btn-sm" id="sup-clear-all" title="مسح جميع عمليات الموردين فقط">مسح بيانات الموردين</button>
                <button type="button" class="btn btn-secondary btn-sm" id="sup-csv">تصدير Excel</button>
                <button type="button" class="btn btn-primary btn-sm" id="sup-print">طباعة التقرير${ctx.ui.supSelectedKeys.length ? ` (${ctx.ui.supSelectedKeys.length})` : ''}</button>
                <button type="button" class="btn btn-navy btn-sm" id="sup-add">+ عملية مورد</button>
              </div>
            </div>
          </div>
        </div>

        ${tab === 'list' ? `
          <div class="kpi-grid">
            <div class="kpi-card accent-navy"><div class="kpi-label">عدد الموردين المعروضين</div><div class="kpi-value">${filteredSups.length}</div></div>
            <div class="kpi-card accent-teal"><div class="kpi-label">إجمالي التعاملات / المشتريات</div><div class="kpi-value">${U().fmtMoney(U().fromMinor(totDebitM), cur)}</div></div>
            <div class="kpi-card accent-emerald"><div class="kpi-label">إجمالي المسدد</div><div class="kpi-value text-success">${U().fmtMoney(U().fromMinor(totPaidM), cur)}</div></div>
            <div class="kpi-card accent-crimson"><div class="kpi-label">إجمالي المستحق للموردين فقط</div><div class="kpi-value text-danger">${U().fmtMoney(U().fromMinor(totDebtOnlyM), cur)}</div></div>
          </div>

          <div class="card">
            <div class="card-body p-0">
              <div class="table-wrap">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th style="width:36px;"><input type="checkbox" id="sup-chk-all" style="accent-color:var(--teal);" title="تحديد الكل للطباعة" /></th>
                      <th>المورد</th><th class="num">الحركات</th><th class="num">إجمالي التعاملات</th><th class="num">المسدد</th><th class="num">المتبقي</th><th>آخر حركة</th><th>الحالة</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${filteredSups.length === 0 ? '<tr><td colspan="8" class="empty-state">لا توجد بيانات موردين مطابقة. يمكنك استيراد ملف CSV من التبويب الثالث.</td></tr>' :
                      filteredSups.map(s => `<tr>
                        <td><input type="checkbox" class="sup-chk" value="${U().esc(s.key)}" ${ctx.ui.supSelectedKeys.includes(s.key) ? 'checked' : ''} style="accent-color:var(--teal);" /></td>
                        <td class="fw-700 text-navy">${U().esc(s.name)}</td>
                        <td class="num">${s.ops}</td>
                        <td class="num">${U().fmtNum(s.debit)}</td>
                        <td class="num text-success">${U().fmtNum(s.paid)}</td>
                        <td class="num fw-700 ${s.remaining > 0.01 ? 'text-danger' : 'text-success'}">${U().fmtMoney(s.remaining, cur)}</td>
                        <td class="num" style="text-align:right;">${U().esc(s.lastDate || '-')}</td>
                        <td>${s.remaining > 0.01 ? '<span class="badge badge-danger">مستحق</span>' : '<span class="badge badge-success">خالص</span>'}</td>
                      </tr>`).join('')}
                  </tbody>
                  ${filteredSups.length ? `<tfoot><tr><td colspan="3">الإجمالي (${filteredSups.length} مورد)</td><td class="num">${U().fmtNum(U().fromMinor(totDebitM))}</td><td class="num text-success">${U().fmtNum(U().fromMinor(totPaidM))}</td><td class="num text-danger">${U().fmtMoney(U().fromMinor(totDebtOnlyM), cur)}</td><td colspan="2" class="fs-xs">المستحق فقط</td></tr></tfoot>` : ''}
                </table>
              </div>
            </div>
          </div>
        ` : `
          <div class="card">
            <div class="card-body p-0">
              <div class="table-wrap">
                <table class="data-table">
                  <thead><tr><th>التاريخ</th><th>المورد</th><th>المرجع</th><th>النوع</th><th class="num">المبلغ</th><th>ملاحظات</th><th class="center">إجراءات</th></tr></thead>
                  <tbody>
                    ${ops.length === 0 ? '<tr><td colspan="7" class="empty-state">لا توجد عمليات موردين.</td></tr>' :
                      ops.map(o => `<tr>
                        <td class="num" style="text-align:right;">${U().esc(o.date)}</td>
                        <td class="fw-600">${U().esc(o.supplier)}</td>
                        <td>${U().esc(o.ref || '-')}</td>
                        <td>${o.type === 'paid' ? '<span class="badge badge-success">سداد</span>' : '<span class="badge badge-danger">فاتورة / مشتريات</span>'}</td>
                        <td class="num fw-700">${U().fmtMoney(o.amount, cur)}</td>
                        <td>${U().esc(o.notes || '')}</td>
                        <td class="center">
                          <div class="action-btns">
                            <button type="button" class="btn btn-secondary btn-xs" data-edit-sp="${U().esc(o.id)}">تعديل</button>
                            <button type="button" class="btn btn-ghost btn-xs" data-del-sp="${U().esc(o.id)}">✕</button>
                          </div>
                        </td>
                      </tr>`).join('')}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        `}
      `}
    `;

    const clearSuppliersData = () => {
      if (!state.suppliers.operations.length) return ctx.toast('بيانات الموردين فارغة بالفعل.', 'info');
      if (!confirm(`تحذير: سيتم مسح جميع عمليات الموردين الحالية (${state.suppliers.operations.length} عملية) حتى تستطيع استيراد ملف جديد بدون تكرار. هل أنت متأكد؟`)) return;
      state.suppliers.operations = [];
      ctx.ui.supSelectedKeys = [];
      ctx.save();
      ctx.toast('تم مسح بيانات الموردين بنجاح — جاهز لاستيراد ملف جديد', 'success');
      ctx.render();
    };

    container.querySelectorAll('[data-sup-tab]').forEach(b => b.addEventListener('click', () => { ctx.ui.supTab = b.dataset.supTab; ctx.render(); }));

    if (tab === 'import') {
      container.querySelector('#sup-clear-all-imp').addEventListener('click', clearSuppliersData);
      const guessSupFields = (headers, fmt = 'auto') => {
        const fields = [
          { key: 'supplier', label: 'اسم المورد *', re: /مورد|جهه|اسم|supplier|vendor|name/i },
          { key: 'date', label: 'التاريخ', re: /تاريخ|date/i },
          { key: 'ref', label: 'المرجع / رقم الفاتورة', re: /مرجع|رقم|فاتوره|ref|no|inv/i },
          { key: 'debit', label: 'مدين / مشتريات', re: /مدين|مشتريات|فاتوره|عليه|debit|purchase/i },
          { key: 'paid', label: 'دائن / مسدد', re: /دائن|مسدد|مدفوع|سداد|دفعه|credit|paid|payment/i },
          { key: 'amount', label: 'المبلغ (تنسيق عمود واحد)', re: /مبلغ|قيمه|اجمالي|amount|total/i },
          { key: 'type', label: 'النوع (مدين/سداد)', re: /نوع|بيان|حركه|type/i },
          { key: 'notes', label: 'ملاحظات', re: /ملاحظ|وصف|تفاصيل|note|desc/i }
        ];
        const mapping = {};
        fields.forEach(fl => { mapping[fl.key] = headers.findIndex(h => fl.re.test(U().normalizeArabic(h))); });
        const detected = fmt === 'auto' ? (mapping.debit >= 0 || mapping.paid >= 0 ? 'dual' : 'single') : fmt;
        return { fields, mapping, fmt: detected };
      };

      container.querySelector('#sup-dl-tpl').addEventListener('click', () => {
        U().exportCSV('suppliers-template.csv',
          ['اسم المورد', 'التاريخ', 'المرجع', 'مدين/مشتريات', 'دائن/مسدد', 'ملاحظات'],
          [
            ['شركة التقنية المتحدة', U().todayISO(), 'INV-101', 15000, 0, 'فاتورة مشتريات'],
            ['شركة التقنية المتحدة', U().todayISO(), 'PAY-201', 0, 10000, 'دفعة بنكية'],
            ['مؤسسة النقل السريع', U().todayISO(), 'TRN-05', 3200, 0, 'شحن']
          ]
        );
      });

      container.querySelector('#sup-imp-file').addEventListener('change', async e => {
        const f = e.target.files[0]; if (!f) return;
        const buf = await f.arrayBuffer();
        const { text, encoding } = U().decodeCsvBuffer(buf);
        const parsed = U().parseCsv(text);
        const fmt = container.querySelector('#sup-imp-fmt').value;
        const { fields, mapping, fmt: detected } = guessSupFields(parsed.headers, fmt);
        ctx.ui.pendingSupCsv = { fileName: f.name, encoding, headers: parsed.headers, rows: parsed.rows, fields, mapping, fmt: detected };
        ctx.render();
      });

      container.querySelectorAll('.sup-imp-map').forEach(sel => sel.addEventListener('change', () => {
        if (ctx.ui.pendingSupCsv) ctx.ui.pendingSupCsv.mapping[sel.dataset.field] = Number(sel.value);
      }));

      const cfBtn = container.querySelector('#sup-imp-confirm');
      if (cfBtn && pendingSup) cfBtn.addEventListener('click', () => {
        const m = pendingSup.mapping;
        const mode = container.querySelector('#sup-imp-mode').value;
        const fmt = container.querySelector('#sup-imp-fmt').value;
        const summaryRe = /^(الاجمالي|المجموع|total|sum|grand total)$/i;
        const imported = [];
        let skipped = 0;

        pendingSup.rows.forEach(r => {
          const g = k => (m[k] >= 0 && m[k] < r.length) ? U().cleanDisplay(r[m[k]]) : '';
          const supplier = g('supplier');
          if (!supplier || summaryRe.test(U().normalizeArabic(supplier))) { skipped++; return; }
          const date = U().parseDateISO(g('date')) || U().todayISO();
          const ref = g('ref');
          const notes = g('notes');
          const useDual = fmt === 'dual' || (fmt === 'auto' && (m.debit >= 0 || m.paid >= 0));

          if (useDual) {
            const dr = U().round2(U().parseCleanNumber(g('debit')) || 0);
            const cr = U().round2(U().parseCleanNumber(g('paid')) || 0);
            if (dr > 0) imported.push({ id: U().uid('sp'), supplier, date, ref, type: 'debit', amount: dr, notes });
            if (cr > 0) imported.push({ id: U().uid('sp'), supplier, date, ref, type: 'paid', amount: cr, notes });
            if (dr <= 0 && cr <= 0) skipped++;
          } else {
            const amt = U().round2(Math.abs(U().parseCleanNumber(g('amount')) || 0));
            if (amt <= 0) { skipped++; return; }
            const tn = U().normalizeArabic(g('type'));
            const isPaid = /سداد|دفع|دائن|paid|credit|payment/.test(tn);
            imported.push({ id: U().uid('sp'), supplier, date, ref, type: isPaid ? 'paid' : 'debit', amount: amt, notes });
          }
        });

        if (!imported.length) return ctx.toast('لم يتم العثور على حركات صالحة في الملف', 'error');
        if (mode === 'replace') state.suppliers.operations = imported;
        else state.suppliers.operations.push(...imported);
        ctx.ui.pendingSupCsv = null;
        ctx.ui.supSelectedKeys = [];
        ctx.ui.supTab = 'list';
        ctx.save();
        ctx.toast(`تم استيراد ${imported.length} حركة مورد (استبعاد ${skipped} صف)`, 'success');
        ctx.render();
      });
      return;
    }

    container.querySelector('#sup-clear-all').addEventListener('click', clearSuppliersData);
    container.querySelector('#sup-search').addEventListener('input', e => { ctx.ui.supSearch = e.target.value; ctx.render(); });
    container.querySelector('#sup-status').addEventListener('change', e => { ctx.ui.supStatus = e.target.value; ctx.render(); });
    container.querySelector('#sup-from').addEventListener('change', e => { ctx.ui.supFrom = e.target.value; ctx.render(); });
    container.querySelector('#sup-to').addEventListener('change', e => { ctx.ui.supTo = e.target.value; ctx.render(); });

    const chkAll = container.querySelector('#sup-chk-all');
    if (chkAll) chkAll.addEventListener('change', () => {
      ctx.ui.supSelectedKeys = chkAll.checked ? filteredSups.map(s => s.key) : [];
      ctx.render();
    });
    container.querySelectorAll('.sup-chk').forEach(cb => cb.addEventListener('change', () => {
      if (cb.checked) { if (!ctx.ui.supSelectedKeys.includes(cb.value)) ctx.ui.supSelectedKeys.push(cb.value); }
      else ctx.ui.supSelectedKeys = ctx.ui.supSelectedKeys.filter(k => k !== cb.value);
      ctx.render();
    }));

    container.querySelector('#sup-csv').addEventListener('click', () => {
      const target = ctx.ui.supSelectedKeys.length ? filteredSups.filter(s => ctx.ui.supSelectedKeys.includes(s.key)) : filteredSups;
      U().exportCSV(`suppliers-${U().todayISO()}.csv`, ['المورد', 'الحركات', 'إجمالي التعاملات', 'المسدد', 'المتبقي'], target.map(s => [s.name, s.ops, s.debit, s.paid, s.remaining]));
      ctx.toast('تم تصدير تقرير الموردين', 'success');
    });

    container.querySelector('#sup-print').addEventListener('click', () => {
      const target = ctx.ui.supSelectedKeys.length ? filteredSups.filter(s => ctx.ui.supSelectedKeys.includes(s.key)) : filteredSups;
      const dM = target.reduce((a, s) => a + U().toMinor(s.debit), 0);
      const pM = target.reduce((a, s) => a + U().toMinor(s.paid), 0);
      const rM = target.filter(s => s.remaining > 0.01).reduce((a, s) => a + U().toMinor(s.remaining), 0);
      const bodyHtml = `<table><thead><tr><th>المورد</th><th class="num">الحركات</th><th class="num">إجمالي التعاملات</th><th class="num">المسدد</th><th class="num">المتبقي</th></tr></thead><tbody>${target.map(s => `<tr><td class="fw-700">${U().esc(s.name)}</td><td class="num">${s.ops}</td><td class="num">${U().fmtNum(s.debit)}</td><td class="num">${U().fmtNum(s.paid)}</td><td class="num fw-700">${U().fmtNum(s.remaining)}</td></tr>`).join('')}</tbody><tfoot><tr><td colspan="2">الإجمالي (${target.length} مورد)</td><td class="num">${U().fmtNum(U().fromMinor(dM))}</td><td class="num">${U().fmtNum(U().fromMinor(pM))}</td><td class="num">${U().fmtMoney(U().fromMinor(rM), cur)}</td></tr></tfoot></table>`;
      P().openPrintPreview({
        state,
        reportTitle: 'تقرير أرصدة ومديونيات الموردين',
        periodLabel: (supFrom || supTo) ? `${supFrom || '...'} إلى ${supTo || '...'}` : 'كل الفترات',
        selectedReps: target.length === 1 ? [target[0].name] : [],
        eyebrowLabel: target.length === 1 ? 'المورد' : '',
        kpis: [
          { label: 'عدد الموردين', value: U().fmtInt(target.length) },
          { label: 'إجمالي التعاملات', value: U().fmtMoney(U().fromMinor(dM), cur) },
          { label: 'إجمالي المسدد', value: U().fmtMoney(U().fromMinor(pM), cur), color: '#0B7A4D' },
          { label: 'المستحق للموردين فقط', value: U().fmtMoney(U().fromMinor(rM), cur), color: '#B83232' }
        ],
        bodyHtml, openModalFn: ctx.openModal, closeModalFn: ctx.closeModal
      });
    });

    const openOpModal = (editOp = null) => {
      ctx.openModal({
        title: editOp ? 'تعديل عملية مورد' : 'إضافة عملية مورد جديدة',
        bodyHtml: `<div class="form-grid">
          <div class="form-group"><label class="form-label">اسم المورد *</label><input type="text" id="sp-name" class="form-control" value="${U().esc(editOp?.supplier || '')}" /></div>
          <div class="form-group"><label class="form-label">التاريخ</label><input type="date" id="sp-date" class="form-control" value="${U().esc(editOp?.date || U().todayISO())}" /></div>
          <div class="form-group"><label class="form-label">نوع العملية</label><select id="sp-type" class="form-control"><option value="debit" ${editOp?.type !== 'paid' ? 'selected' : ''}>فاتورة مشتريات / مديونية</option><option value="paid" ${editOp?.type === 'paid' ? 'selected' : ''}>سداد دفعة للمورد</option></select></div>
          <div class="form-group"><label class="form-label">المبلغ *</label><input type="number" step="0.01" id="sp-amt" class="form-control num" value="${editOp?.amount || ''}" /></div>
          <div class="form-group"><label class="form-label">المرجع</label><input type="text" id="sp-ref" class="form-control" value="${U().esc(editOp?.ref || '')}" /></div>
          <div class="form-group"><label class="form-label">ملاحظات</label><input type="text" id="sp-notes" class="form-control" value="${U().esc(editOp?.notes || '')}" /></div>
        </div>`,
        footerHtml: `<button type="button" class="btn btn-secondary" data-close-modal>إلغاء</button><button type="button" class="btn btn-primary" id="sp-save">${editOp ? 'حفظ التعديل' : 'إضافة'}</button>`,
        onMount: (modal) => modal.querySelector('#sp-save').addEventListener('click', () => {
          const supplier = U().cleanDisplay(modal.querySelector('#sp-name').value);
          const amount = U().round2(Number(modal.querySelector('#sp-amt').value) || 0);
          if (!supplier || amount <= 0) return ctx.toast('أدخل اسم المورد والمبلغ', 'error');
          const data = { supplier, date: modal.querySelector('#sp-date').value, type: modal.querySelector('#sp-type').value, amount, ref: modal.querySelector('#sp-ref').value.trim(), notes: modal.querySelector('#sp-notes').value.trim() };
          if (editOp) Object.assign(editOp, data);
          else state.suppliers.operations.push({ id: U().uid('sp'), ...data });
          ctx.save(); ctx.closeModal(); ctx.toast(editOp ? 'تم تعديل العملية' : 'تمت إضافة العملية', 'success'); ctx.render();
        })
      });
    };

    container.querySelector('#sup-add').addEventListener('click', () => openOpModal(null));
    container.querySelectorAll('[data-edit-sp]').forEach(b => b.addEventListener('click', () => {
      const op = state.suppliers.operations.find(o => o.id === b.dataset.editSp);
      if (op) openOpModal(op);
    }));
    container.querySelectorAll('[data-del-sp]').forEach(b => b.addEventListener('click', () => {
      if (!confirm('حذف هذه العملية نهائيًا؟')) return;
      state.suppliers.operations = state.suppliers.operations.filter(o => o.id !== b.dataset.delSp);
      ctx.save(); ctx.render();
    }));
  }

  // ---------- 3. CUSTODY V2 (SPLIT INCOME/EXPENSE COLUMNS + PERIOD FILTER + PIN LOCK + FULL CRUD) ----------
  function renderCustody(container, ctx) {
    const state = ctx.getState();
    const cur = state.company.currency || 'ر.س';
    const tab = ctx.ui.cusTab || 'ledger';
    const cus = computeCustodySummary(state);
    const activeId = state.custody.activeCustodianId || cus.byCust[0]?.id;
    const active = cus.byCust.find(c => c.id === activeId) || cus.byCust[0];
    const isLocked = Boolean(active && active.pinHash && !ctx.ui.unlockedCustodians?.[active.id]);

    const q = U().normalizeArabic(ctx.ui.cusSearch || '');
    const fType = ctx.ui.cusType || 'all';
    const fCat = ctx.ui.cusCat || 'all';
    const fFrom = ctx.ui.cusFrom || '';
    const fTo = ctx.ui.cusTo || '';

    // Compute exact opening balance prior to fFrom + running balance inside selected period!
    const allActiveTxs = (state.custody.transactions || [])
      .filter(t => active && t.custodianId === active.id)
      .sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.id || '').localeCompare(b.id || ''));

    let openBalM = U().toMinor(active?.openingBalance || 0);
    const periodRows = [];
    let perIncM = 0, perExpM = 0;

    allActiveTxs.forEach(t => {
      const aM = U().toMinor(t.amount);
      if (fFrom && t.date && t.date < fFrom) {
        openBalM += t.type === 'income' ? aM : -aM;
        return;
      }
      if (fTo && t.date && t.date > fTo) return;
      periodRows.push(t);
    });

    let runningM = openBalM;
    const enrichedTxs = periodRows.map(t => {
      const aM = U().toMinor(t.amount);
      if (t.type === 'income') runningM += aM; else runningM -= aM;
      return { ...t, runningBalance: U().fromMinor(runningM) };
    }).filter(t => fType === 'all' || t.type === fType)
      .filter(t => fCat === 'all' || U().normalizeArabic(t.category || '') === U().normalizeArabic(fCat))
      .filter(t => !q || U().normalizeArabic(t.notes || '').includes(q) || U().normalizeArabic(t.category || '').includes(q) || U().normalizeArabic(t.party || '').includes(q));

    const periodClosingM = runningM;
    const isSubFiltered = fType !== 'all' || fCat !== 'all' || Boolean(q);
    enrichedTxs.forEach(t => {
      if (t.type === 'income') perIncM += U().toMinor(t.amount);
      else perExpM += U().toMinor(t.amount);
    });

    const expCats = state.custody.categories.expense || [];
    const incCats = state.custody.categories.income || [];
    const allCats = [...new Set([...expCats, ...incCats])];

    const promptPinUnlock = (cust, onUnlocked) => {
      ctx.openModal({
        title: `🔒 إدخال كلمة سر العهدة: ${cust.name}`,
        size: 'modal-sm',
        bodyHtml: `<div class="form-group"><label class="form-label">كلمة السر الخاصة بالعهدة</label><input type="password" id="unlock-pin-inp" class="form-control" placeholder="أدخل كلمة السر..." autofocus /></div>`,
        footerHtml: `<button type="button" class="btn btn-secondary" data-close-modal>إلغاء</button><button type="button" class="btn btn-primary" id="unlock-pin-btn">فتح العهدة</button>`,
        onMount: (modal) => {
          const go = () => {
            const val = modal.querySelector('#unlock-pin-inp').value;
            if (hashPin(val) === cust.pinHash) {
              ctx.ui.unlockedCustodians[cust.id] = true;
              ctx.closeModal();
              ctx.toast(`تم فتح العهدة «${cust.name}» بنجاح`, 'success');
              onUnlocked();
            } else {
              ctx.toast('كلمة السر غير صحيحة!', 'error');
            }
          };
          modal.querySelector('#unlock-pin-btn').addEventListener('click', go);
          modal.querySelector('#unlock-pin-inp').addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
        }
      });
    };

    container.innerHTML = `
      <div class="tabs">
        <button type="button" class="tab-btn ${tab === 'ledger' ? 'active' : ''}" data-cus-tab="ledger">كشف العهدة (إيراد / مصروف)</button>
        <button type="button" class="tab-btn ${tab === 'categories' ? 'active' : ''}" data-cus-tab="categories">إدارة البنود والتصنيفات (${expCats.length + incCats.length})</button>
        <button type="button" class="tab-btn ${tab === 'people' ? 'active' : ''}" data-cus-tab="people">الأشخاص والعهد وكلمات السر (${cus.byCust.length})</button>
      </div>

      ${tab === 'ledger' ? `
        <div class="kpi-grid">
          ${cus.byCust.map(c => `
            <div class="kpi-card ${c.id === active?.id ? 'accent-teal' : 'accent-navy'} clickable" data-pick-cust="${U().esc(c.id)}">
              <div class="kpi-label">${c.pinHash ? '🔒 ' : ''}${U().esc(c.name)} ${c.id === active?.id ? '<span class="badge badge-teal">نشطة</span>' : ''}</div>
              <div class="kpi-value ${c.balance >= 0 ? 'text-teal' : 'text-danger'}">${c.pinHash && !ctx.ui.unlockedCustodians?.[c.id] ? '••••••' : U().fmtMoney(c.balance, cur)}</div>
              <div class="kpi-sub"><span>${c.pinHash ? (ctx.ui.unlockedCustodians?.[c.id] ? 'مفتوحة' : 'محمية بكلمة سر') : `وارد: ${U().fmtNum(c.income)}`}</span></div>
            </div>
          `).join('')}
        </div>

        ${isLocked ? `
          <div class="card">
            <div class="card-body empty-state" style="padding:46px 20px;">
              <div style="font-size:2.2rem;margin-bottom:8px;">🔒</div>
              <h3 class="text-navy" style="margin-bottom:6px;">العهدة «${U().esc(active.name)}» محمية بكلمة سر</h3>
              <p class="fs-sm text-muted mb-16">أدخل كلمة السر لعرض الحركات وكشف الحساب أو التعديل عليها.</p>
              <button type="button" class="btn btn-primary" id="btn-unlock-active">إدخال كلمة السر وفتح العهدة</button>
            </div>
          </div>
        ` : `
          <div class="kpi-grid">
            <div class="kpi-card accent-navy"><div class="kpi-label">رصيد أول الفترة ${fFrom ? `(${fFrom})` : ''}</div><div class="kpi-value">${U().fmtMoney(U().fromMinor(openBalM), cur)}</div></div>
            <div class="kpi-card accent-emerald"><div class="kpi-label">${isSubFiltered ? 'الإيرادات (المفلترة)' : 'إجمالي الإيرادات / التغذية'}</div><div class="kpi-value text-success">${U().fmtMoney(U().fromMinor(perIncM), cur)}</div></div>
            <div class="kpi-card accent-crimson"><div class="kpi-label">${isSubFiltered ? 'المصروفات (المفلترة)' : 'إجمالي المصروفات'}</div><div class="kpi-value text-danger">${U().fmtMoney(U().fromMinor(perExpM), cur)}</div></div>
            <div class="kpi-card accent-teal"><div class="kpi-label">${isSubFiltered ? 'الرصيد الختامي للفترة' : 'الرصيد الختامي'}</div><div class="kpi-value text-teal">${U().fmtMoney(U().fromMinor(periodClosingM), cur)}</div></div>
          </div>

          <div class="card mb-12">
            <div class="card-body" style="padding:12px 14px;">
              <div class="toolbar" style="margin-bottom:0;">
                <div class="toolbar-group">
                  <input type="search" id="cus-q" class="form-control input-sm" style="width:165px;" placeholder="بحث بالبند أو البيان..." value="${U().esc(ctx.ui.cusSearch || '')}" autocomplete="off" />
                  <select id="cus-type" class="form-control input-sm" style="width:118px;">
                    <option value="all" ${fType === 'all' ? 'selected' : ''}>الكل</option>
                    <option value="income" ${fType === 'income' ? 'selected' : ''}>إيراد فقط</option>
                    <option value="expense" ${fType === 'expense' ? 'selected' : ''}>مصروف فقط</option>
                  </select>
                  <select id="cus-cat" class="form-control input-sm" style="width:140px;">
                    <option value="all" ${fCat === 'all' ? 'selected' : ''}>جميع البنود</option>
                    ${allCats.map(ct => `<option value="${U().esc(ct)}" ${fCat === ct ? 'selected' : ''}>${U().esc(ct)}</option>`).join('')}
                  </select>
                  <input type="date" id="cus-from" class="form-control input-sm" style="width:132px;" value="${U().esc(fFrom)}" title="كشف حساب من تاريخ" />
                  <input type="date" id="cus-to" class="form-control input-sm" style="width:132px;" value="${U().esc(fTo)}" title="كشف حساب إلى تاريخ" />
                  ${(fFrom || fTo) ? '<button type="button" class="btn btn-ghost btn-xs" id="cus-clear-dates">كل الفترات</button>' : ''}
                </div>
                <div class="toolbar-group">
                  <button type="button" class="btn btn-success-soft btn-sm" id="cus-add-inc">+ إضافة إيراد</button>
                  <button type="button" class="btn btn-danger-soft btn-sm" id="cus-add-exp">+ إضافة مصروف</button>
                  <button type="button" class="btn btn-secondary btn-sm" id="cus-csv">Excel</button>
                  <button type="button" class="btn btn-primary btn-sm" id="cus-print">طباعة كشف الحساب</button>
                  <button type="button" class="btn btn-danger-soft btn-sm" id="cus-clear-data" title="مسح حركات العهدة فقط">مسح بيانات العهدة</button>
                  ${active?.pinHash ? '<button type="button" class="btn btn-ghost btn-xs" id="cus-lock-now" title="قفل العهدة الآن">🔒 قفل</button>' : ''}
                </div>
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-body p-0">
              <div class="table-wrap">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>التاريخ</th>
                      <th>البند / التصنيف</th>
                      <th>البيان / ملاحظات</th>
                      <th class="num" style="background:var(--emerald-soft);color:var(--emerald);">إيراد / تغذية</th>
                      <th class="num" style="background:var(--crimson-soft);color:var(--crimson);">مصروف</th>
                      <th class="num">الرصيد</th>
                      <th class="center">تعديل / حذف</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr style="background:var(--bg-muted);font-weight:700;">
                      <td colspan="5">رصيد أول الفترة ${fFrom ? `قبل ${U().esc(fFrom)}` : '(الافتتاحي)'}</td>
                      <td class="num">${U().fmtNum(U().fromMinor(openBalM))}</td>
                      <td></td>
                    </tr>
                    ${enrichedTxs.length === 0 ? '<tr><td colspan="7" class="empty-state">لا توجد حركات في هذه الفترة.</td></tr>' :
                      enrichedTxs.map(t => `<tr>
                        <td class="num" style="text-align:right;">${U().esc(t.date)}</td>
                        <td class="fw-600">${U().esc(t.category || '-')}</td>
                        <td>${U().esc(t.notes || '-')}</td>
                        <td class="num fw-700 text-success" style="background:rgba(11,122,77,0.03);">${t.type === 'income' ? U().fmtNum(t.amount) : '-'}</td>
                        <td class="num fw-700 text-danger" style="background:rgba(184,50,50,0.03);">${t.type === 'expense' ? U().fmtNum(t.amount) : '-'}</td>
                        <td class="num fw-700">${U().fmtNum(t.runningBalance)}</td>
                        <td class="center">
                          <div class="action-btns">
                            <button type="button" class="btn btn-secondary btn-xs" data-edit-tx="${U().esc(t.id)}">تعديل</button>
                            <button type="button" class="btn btn-danger-soft btn-xs" data-del-tx="${U().esc(t.id)}">حذف</button>
                          </div>
                        </td>
                      </tr>`).join('')}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colspan="3">الإجمالي والرصيد الختامي${isSubFiltered ? ' للفترة' : ''} (${enrichedTxs.length} حركة)</td>
                      <td class="num text-success">${U().fmtNum(U().fromMinor(perIncM))}</td>
                      <td class="num text-danger">${U().fmtNum(U().fromMinor(perExpM))}</td>
                      <td class="num text-teal">${U().fmtMoney(U().fromMinor(periodClosingM), cur)}</td>
                      <td></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          </div>
        `}
      ` : tab === 'categories' ? `
        <div class="grid-2">
          <div class="card">
            <div class="card-header"><div class="card-title">بنود المصروفات (${expCats.length})</div></div>
            <div class="card-body">
              <div class="flex gap-8 mb-12">
                <input type="text" id="new-exp-cat" class="form-control input-sm" placeholder="اكتب اسم بند مصروف جديد..." />
                <button type="button" class="btn btn-primary btn-sm" id="add-exp-cat">+ إضافة</button>
              </div>
              <div style="border:1px solid var(--border);border-radius:8px;">
                ${expCats.length === 0 ? '<div class="empty-state" style="padding:18px;">لا توجد بنود</div>' :
                  expCats.map((ct, i) => `
                    <div class="cat-item-row">
                      <span class="fw-600">${U().esc(ct)}</span>
                      <div class="action-btns">
                        <button type="button" class="btn btn-secondary btn-xs" data-edit-cat="expense:${i}">تعديل</button>
                        <button type="button" class="btn btn-danger-soft btn-xs" data-del-cat="expense:${i}">حذف</button>
                      </div>
                    </div>
                  `).join('')}
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-header"><div class="card-title">بنود الإيرادات والتغذية (${incCats.length})</div></div>
            <div class="card-body">
              <div class="flex gap-8 mb-12">
                <input type="text" id="new-inc-cat" class="form-control input-sm" placeholder="اكتب اسم بند إيراد/تغذية جديد..." />
                <button type="button" class="btn btn-primary btn-sm" id="add-inc-cat">+ إضافة</button>
              </div>
              <div style="border:1px solid var(--border);border-radius:8px;">
                ${incCats.length === 0 ? '<div class="empty-state" style="padding:18px;">لا توجد بنود</div>' :
                  incCats.map((ct, i) => `
                    <div class="cat-item-row">
                      <span class="fw-600">${U().esc(ct)}</span>
                      <div class="action-btns">
                        <button type="button" class="btn btn-secondary btn-xs" data-edit-cat="income:${i}">تعديل</button>
                        <button type="button" class="btn btn-danger-soft btn-xs" data-del-cat="income:${i}">حذف</button>
                      </div>
                    </div>
                  `).join('')}
              </div>
            </div>
          </div>
        </div>
      ` : `
        <div class="toolbar">
          <div class="toolbar-group"><span class="form-hint">يمكنك تعيين كلمة سر خاصة لكل شخص/عهدة لحماية كشف حسابها وتعديلاتها.</span></div>
          <div class="toolbar-group"><button type="button" class="btn btn-primary btn-sm" id="cus-add-person">+ إضافة عهدة / شخص جديد</button></div>
        </div>
        <div class="card">
          <div class="card-body p-0">
            <div class="table-wrap">
              <table class="data-table">
                <thead><tr><th>اسم العهدة / الشخص</th><th>الحماية</th><th>الدور / القسم</th><th class="num">الافتتاحي</th><th class="num">الرصيد المتاح</th><th class="center">إجراءات</th></tr></thead>
                <tbody>
                  ${cus.byCust.map(c => `<tr>
                    <td class="fw-700 text-navy">${U().esc(c.name)} ${c.id === active?.id ? '<span class="badge badge-teal">نشطة</span>' : ''}</td>
                    <td>${c.pinHash ? '<span class="badge badge-gold">🔒 محمية بكلمة سر</span>' : '<span class="badge badge-muted">بدون كلمة سر</span>'}</td>
                    <td>${U().esc([c.role, c.department].filter(Boolean).join(' • ') || '-')}</td>
                    <td class="num">${U().fmtNum(c.openingBalance || 0)}</td>
                    <td class="num fw-700 ${c.balance >= 0 ? 'text-teal' : 'text-danger'}">${c.pinHash && !ctx.ui.unlockedCustodians?.[c.id] ? '••••••' : U().fmtMoney(c.balance, cur)}</td>
                    <td class="center">
                      <div class="action-btns">
                        <button type="button" class="btn btn-secondary btn-xs" data-edit-person="${U().esc(c.id)}">تعديل / كلمة سر</button>
                        <button type="button" class="btn btn-danger-soft btn-xs" data-del-person="${U().esc(c.id)}">حذف</button>
                      </div>
                    </td>
                  </tr>`).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `}
    `;

    container.querySelectorAll('[data-cus-tab]').forEach(b => b.addEventListener('click', () => { ctx.ui.cusTab = b.dataset.cusTab; ctx.render(); }));

    // Add / Edit Transaction Modal (NO "الجهة / المستفيد" field as requested!)
    const openTxModal = (editTx = null, defaultType = 'expense') => {
      const defType = editTx?.type || defaultType;
      const buildCatOpts = (tp, selVal = '') => {
        const list = tp === 'income' ? incCats : expCats;
        return list.map(ct => `<option value="${U().esc(ct)}" ${ct === selVal ? 'selected' : ''}>${U().esc(ct)}</option>`).join('');
      };
      ctx.openModal({
        title: editTx ? 'تعديل حركة العهدة' : (defType === 'income' ? `إضافة إيراد / تغذية — ${active?.name || ''}` : `إضافة مصروف — ${active?.name || ''}`),
        bodyHtml: `<div class="form-grid">
          <div class="form-group"><label class="form-label">النوع</label><select id="tx-type" class="form-control"><option value="income" ${defType === 'income' ? 'selected' : ''}>إيراد / تغذية (جانب الإيراد)</option><option value="expense" ${defType === 'expense' ? 'selected' : ''}>مصروف (جانب المصروف)</option></select></div>
          <div class="form-group"><label class="form-label">التاريخ</label><input type="date" id="tx-date" class="form-control" value="${U().esc(editTx?.date || U().todayISO())}" /></div>
          <div class="form-group"><label class="form-label">البند / التصنيف</label><select id="tx-cat-sel" class="form-control">${buildCatOpts(defType, editTx?.category || '')}</select></div>
          <div class="form-group"><label class="form-label">أو اكتب بندًا جديدًا</label><input type="text" id="tx-cat-new" class="form-control" placeholder="اختياري — يُضاف تلقائيًا للبنود" /></div>
          <div class="form-group"><label class="form-label">المبلغ *</label><input type="number" step="0.01" id="tx-amt" class="form-control num" value="${editTx?.amount || ''}" /></div>
          <div class="form-group"><label class="form-label">ملاحظات / البيان</label><input type="text" id="tx-notes" class="form-control" value="${U().esc(editTx?.notes || '')}" placeholder="تفاصيل الحركة..." /></div>
        </div>`,
        footerHtml: `<button type="button" class="btn btn-secondary" data-close-modal>إلغاء</button><button type="button" class="btn btn-primary" id="tx-save">${editTx ? 'حفظ التعديلات' : 'حفظ الحركة'}</button>`,
        onMount: (modal) => {
          const tpSel = modal.querySelector('#tx-type');
          const catSel = modal.querySelector('#tx-cat-sel');
          tpSel.addEventListener('change', () => { catSel.innerHTML = buildCatOpts(tpSel.value); });
          modal.querySelector('#tx-save').addEventListener('click', () => {
            const amount = U().round2(Number(modal.querySelector('#tx-amt').value) || 0);
            if (amount <= 0) return ctx.toast('أدخل مبلغًا صحيحًا', 'error');
            const tp = tpSel.value;
            const customCat = U().cleanDisplay(modal.querySelector('#tx-cat-new').value);
            const category = customCat || catSel.value || 'أخرى';
            if (customCat) {
              const targetList = tp === 'income' ? state.custody.categories.income : state.custody.categories.expense;
              if (!targetList.some(x => U().normalizeArabic(x) === U().normalizeArabic(customCat))) targetList.push(customCat);
            }
            const data = { date: modal.querySelector('#tx-date').value, type: tp, category, amount, notes: modal.querySelector('#tx-notes').value.trim() };
            if (editTx) Object.assign(editTx, data);
            else state.custody.transactions.push({ id: U().uid('tx'), custodianId: active.id, ...data });
            ctx.save(); ctx.closeModal(); ctx.toast(editTx ? 'تم تعديل الحركة بنجاح' : 'تمت إضافة الحركة بنجاح', 'success'); ctx.render();
          });
        }
      });
    };

    const openPersonModal = (editCust = null) => {
      ctx.openModal({
        title: editCust ? `تعديل بيانات وكلمة سر العهدة: ${editCust.name}` : 'إنشاء عهدة / أمين عهدة جديد',
        bodyHtml: `<div class="form-grid">
          <div class="form-group"><label class="form-label">الاسم *</label><input type="text" id="cp-name" class="form-control" value="${U().esc(editCust?.name || '')}" /></div>
          <div class="form-group"><label class="form-label">الوظيفة / الصفة</label><input type="text" id="cp-role" class="form-control" value="${U().esc(editCust?.role || '')}" /></div>
          <div class="form-group"><label class="form-label">الرصيد الافتتاحي</label><input type="number" step="0.01" id="cp-open" class="form-control num" value="${editCust?.openingBalance ?? 0}" /></div>
          <div class="form-group"><label class="form-label">تاريخ الافتتاح</label><input type="date" id="cp-date" class="form-control" value="${U().esc(editCust?.openingDate || U().todayISO())}" /></div>
          <div class="form-group"><label class="form-label">القسم</label><input type="text" id="cp-dept" class="form-control" value="${U().esc(editCust?.department || '')}" /></div>
          <div class="form-group"><label class="form-label">الهاتف</label><input type="text" id="cp-phone" class="form-control" value="${U().esc(editCust?.phone || '')}" /></div>
          <div class="form-group span-2">
            <label class="form-label">كلمة سر خاصة بهذه العهدة ${editCust?.pinHash ? '(اتركها فارغة للإبقاء على الحالية)' : '(اختياري)'}</label>
            <input type="password" id="cp-pin" class="form-control" placeholder="أدخل كلمة سر أو رقم سري..." autocomplete="new-password" />
          </div>
          ${editCust?.pinHash ? `<div class="form-group span-2"><label style="display:flex;align-items:center;gap:6px;cursor:pointer;font-size:0.84rem;"><input type="checkbox" id="cp-remove-pin" style="accent-color:var(--crimson);" /><span>إزالة كلمة السر من هذه العهدة</span></label></div>` : ''}
        </div>`,
        footerHtml: `<button type="button" class="btn btn-secondary" data-close-modal>إلغاء</button><button type="button" class="btn btn-primary" id="cp-save">${editCust ? 'حفظ التعديل' : 'إنشاء'}</button>`,
        onMount: (modal) => modal.querySelector('#cp-save').addEventListener('click', () => {
          const name = U().cleanDisplay(modal.querySelector('#cp-name').value);
          if (!name) return ctx.toast('أدخل اسم العهدة', 'error');
          const pinInput = modal.querySelector('#cp-pin').value.trim();
          const removePin = modal.querySelector('#cp-remove-pin')?.checked;
          const data = {
            name,
            role: modal.querySelector('#cp-role').value.trim(),
            openingBalance: U().round2(Number(modal.querySelector('#cp-open').value) || 0),
            openingDate: modal.querySelector('#cp-date').value || U().todayISO(),
            department: modal.querySelector('#cp-dept').value.trim(),
            phone: modal.querySelector('#cp-phone').value.trim()
          };
          if (removePin) data.pinHash = '';
          else if (pinInput) data.pinHash = hashPin(pinInput);
          else if (editCust?.pinHash) data.pinHash = editCust.pinHash;

          if (editCust) Object.assign(editCust, data);
          else {
            const id = U().uid('cust');
            state.custody.custodians.push({ id, ...data });
            state.custody.activeCustodianId = id;
            if (data.pinHash) ctx.ui.unlockedCustodians[id] = true;
          }
          ctx.save(); ctx.closeModal(); ctx.toast(editCust ? 'تم تعديل العهدة بنجاح' : 'تمت إضافة العهدة بنجاح', 'success'); ctx.render();
        })
      });
    };

    if (tab === 'ledger') {
      container.querySelectorAll('[data-pick-cust]').forEach(el => el.addEventListener('click', () => {
        const cid = el.dataset.pickCust;
        const cObj = state.custody.custodians.find(x => x.id === cid);
        state.custody.activeCustodianId = cid;
        ctx.save();
        if (cObj && cObj.pinHash && !ctx.ui.unlockedCustodians?.[cid]) {
          promptPinUnlock(cObj, () => ctx.render());
        } else {
          ctx.render();
        }
      }));

      const unlockBtn = container.querySelector('#btn-unlock-active');
      if (unlockBtn && active) unlockBtn.addEventListener('click', () => promptPinUnlock(active, () => ctx.render()));

      if (!isLocked) {
        container.querySelector('#cus-q').addEventListener('input', e => { ctx.ui.cusSearch = e.target.value; ctx.render(); });
        container.querySelector('#cus-type').addEventListener('change', e => { ctx.ui.cusType = e.target.value; ctx.render(); });
        container.querySelector('#cus-cat').addEventListener('change', e => { ctx.ui.cusCat = e.target.value; ctx.render(); });
        container.querySelector('#cus-from').addEventListener('change', e => { ctx.ui.cusFrom = e.target.value; ctx.render(); });
        container.querySelector('#cus-to').addEventListener('change', e => { ctx.ui.cusTo = e.target.value; ctx.render(); });
        const cd = container.querySelector('#cus-clear-dates');
        if (cd) cd.addEventListener('click', () => { ctx.ui.cusFrom = ''; ctx.ui.cusTo = ''; ctx.render(); });
        const lockBtn = container.querySelector('#cus-lock-now');
        if (lockBtn) lockBtn.addEventListener('click', () => { delete ctx.ui.unlockedCustodians[active.id]; ctx.render(); });

        const clearCusBtn = container.querySelector('#cus-clear-data');
        if (clearCusBtn) clearCusBtn.addEventListener('click', () => {
          const activeCnt = (state.custody.transactions || []).filter(t => active && t.custodianId === active.id).length;
          const totalCnt = (state.custody.transactions || []).length;
          const hasOtherLocked = (state.custody.custodians || []).some(c => c.id !== active?.id && c.pinHash && !ctx.ui.unlockedCustodians?.[c.id]);
          ctx.openModal({
            title: 'مسح بيانات العهدة فقط',
            size: 'modal-sm',
            bodyHtml: `
              <p class="fs-sm text-secondary mb-12">لن تتأثر الفواتير أو عروض الأسعار أو الموردين أو بنود التصنيفات.</p>
              <label style="display:flex;align-items:center;gap:8px;padding:9px 10px;background:var(--bg-muted);border:1px solid var(--border);border-radius:8px;margin-bottom:10px;cursor:pointer;font-size:0.84rem;">
                <input type="checkbox" id="cus-reset-opening" style="accent-color:var(--crimson);width:15px;height:15px;" />
                <span>تصفير الرصيد الافتتاحي أيضًا إلى 0.00</span>
              </label>
              <div class="flex flex-col gap-8" style="display:flex;flex-direction:column;gap:8px;">
                <button type="button" class="btn btn-danger-soft" id="cus-do-clear-active">مسح حركات «${U().esc(active?.name || 'العهدة الحالية')}» فقط (${activeCnt} حركة)</button>
                <button type="button" class="btn btn-danger" id="cus-do-clear-all" ${hasOtherLocked ? 'disabled title="افتح جميع العهد المحمية بكلمة سر أولاً"' : ''}>مسح جميع حركات كل العهد (${totalCnt} حركة)</button>
                ${hasOtherLocked ? '<div class="fs-xs text-warning">يوجد عهدة أخرى محمية بكلمة سر — افتحها أولاً لمسح الكل.</div>' : ''}
              </div>
            `,
            footerHtml: `<button type="button" class="btn btn-secondary" data-close-modal>إلغاء</button>`,
            onMount: (modal) => {
              const resetOpen = () => modal.querySelector('#cus-reset-opening').checked;
              modal.querySelector('#cus-do-clear-active').addEventListener('click', () => {
                if (!active) return;
                if (!activeCnt && !resetOpen()) { ctx.closeModal(); return ctx.toast('حركات هذه العهدة فارغة بالفعل.', 'info'); }
                if (!confirm(`تأكيد نهائي: مسح حركات العهدة «${active.name}» (${activeCnt} حركة)؟`)) return;
                state.custody.transactions = (state.custody.transactions || []).filter(t => t.custodianId !== active.id);
                if (resetOpen()) {
                  const raw = (state.custody.custodians || []).find(c => c.id === active.id);
                  if (raw) raw.openingBalance = 0;
                }
                ctx.save(); ctx.closeModal();
                ctx.toast(`تم مسح بيانات العهدة «${active.name}» بنجاح`, 'success');
                ctx.render();
              });
              const allBtn = modal.querySelector('#cus-do-clear-all');
              if (allBtn && !allBtn.disabled) allBtn.addEventListener('click', () => {
                if (!totalCnt && !resetOpen()) { ctx.closeModal(); return ctx.toast('جميع حركات العهد فارغة بالفعل.', 'info'); }
                if (!confirm(`تأكيد نهائي: مسح جميع حركات كل العهد (${totalCnt} حركة)؟`)) return;
                state.custody.transactions = [];
                if (resetOpen()) (state.custody.custodians || []).forEach(c => { c.openingBalance = 0; });
                ctx.save(); ctx.closeModal();
                ctx.toast('تم مسح جميع حركات العهد بنجاح', 'success');
                ctx.render();
              });
            }
          });
        });

        container.querySelector('#cus-add-inc').addEventListener('click', () => openTxModal(null, 'income'));
        container.querySelector('#cus-add-exp').addEventListener('click', () => openTxModal(null, 'expense'));
        container.querySelectorAll('[data-edit-tx]').forEach(b => b.addEventListener('click', () => {
          const tx = state.custody.transactions.find(t => t.id === b.dataset.editTx);
          if (tx) openTxModal(tx);
        }));
        container.querySelectorAll('[data-del-tx]').forEach(b => b.addEventListener('click', () => {
          if (!confirm('هل تريد حذف هذه الحركة نهائيًا؟')) return;
          state.custody.transactions = state.custody.transactions.filter(t => t.id !== b.dataset.delTx);
          ctx.save(); ctx.render();
        }));
        container.querySelector('#cus-csv').addEventListener('click', () => {
          U().exportCSV(`custody-statement-${U().todayISO()}.csv`, ['التاريخ', 'البند', 'البيان', 'إيراد / تغذية', 'مصروف', 'الرصيد'],
            enrichedTxs.map(t => [t.date, t.category, t.notes, t.type === 'income' ? t.amount : 0, t.type === 'expense' ? t.amount : 0, t.runningBalance]));
          ctx.toast('تم تصدير كشف حساب العهدة', 'success');
        });
        container.querySelector('#cus-print').addEventListener('click', () => {
          const periodLbl = (fFrom || fTo) ? `${fFrom || '...'} إلى ${fTo || '...'}` : 'كل الفترات';
          const bodyHtml = `<table>
            <thead><tr><th>التاريخ</th><th>البند</th><th>البيان</th><th class="num">إيراد / تغذية</th><th class="num">مصروف</th><th class="num">الرصيد</th></tr></thead>
            <tbody>
              <tr><td colspan="5"><strong>رصيد أول الفترة</strong></td><td class="num"><strong>${U().fmtNum(U().fromMinor(openBalM))}</strong></td></tr>
              ${enrichedTxs.map(t => `<tr><td class="num" style="text-align:right;">${U().esc(t.date)}</td><td>${U().esc(t.category || '-')}</td><td>${U().esc(t.notes || '-')}</td><td class="num">${t.type === 'income' ? U().fmtNum(t.amount) : '-'}</td><td class="num">${t.type === 'expense' ? U().fmtNum(t.amount) : '-'}</td><td class="num fw-700">${U().fmtNum(t.runningBalance)}</td></tr>`).join('')}
            </tbody>
            <tfoot><tr><td colspan="3">الإجمالي والرصيد الختامي${isSubFiltered ? ' للفترة' : ''}</td><td class="num">${U().fmtNum(U().fromMinor(perIncM))}</td><td class="num">${U().fmtNum(U().fromMinor(perExpM))}</td><td class="num">${U().fmtMoney(U().fromMinor(periodClosingM), cur)}</td></tr></tfoot>
          </table>`;
          P().openPrintPreview({
            state,
            reportTitle: 'كشف حساب عهدة نقدية',
            periodLabel: periodLbl,
            selectedReps: active ? [active.name] : [],
            eyebrowLabel: 'أمين العهدة',
            kpis: [
              { label: 'رصيد أول الفترة', value: U().fmtMoney(U().fromMinor(openBalM), cur) },
              { label: isSubFiltered ? 'الإيرادات (المفلترة)' : 'إجمالي الإيرادات', value: U().fmtMoney(U().fromMinor(perIncM), cur), color: '#0B7A4D' },
              { label: isSubFiltered ? 'المصروفات (المفلترة)' : 'إجمالي المصروفات', value: U().fmtMoney(U().fromMinor(perExpM), cur), color: '#B83232' },
              { label: isSubFiltered ? 'الرصيد الختامي للفترة' : 'الرصيد الختامي', value: U().fmtMoney(U().fromMinor(periodClosingM), cur), color: '#0C7C74' }
            ],
            bodyHtml, openModalFn: ctx.openModal, closeModalFn: ctx.closeModal
          });
        });
      }
    } else if (tab === 'categories') {
      const addCat = (type, inpId) => {
        const val = U().cleanDisplay(container.querySelector(inpId).value);
        if (!val) return;
        const arr = type === 'income' ? state.custody.categories.income : state.custody.categories.expense;
        if (arr.some(x => U().normalizeArabic(x) === U().normalizeArabic(val))) return ctx.toast('هذا البند موجود بالفعل', 'warning');
        arr.push(val); ctx.save(); ctx.toast(`تمت إضافة البند «${val}»`, 'success'); ctx.render();
      };
      container.querySelector('#add-exp-cat').addEventListener('click', () => addCat('expense', '#new-exp-cat'));
      container.querySelector('#add-inc-cat').addEventListener('click', () => addCat('income', '#new-inc-cat'));

      container.querySelectorAll('[data-edit-cat]').forEach(b => b.addEventListener('click', () => {
        const [type, idxStr] = b.dataset.editCat.split(':');
        const idx = Number(idxStr);
        const arr = type === 'income' ? state.custody.categories.income : state.custody.categories.expense;
        const oldName = arr[idx];
        const nextName = U().cleanDisplay(prompt('اكتب الاسم الجديد للبند (سيتم تحديث الحركات المرتبطة تلقائيًا):', oldName) || '');
        if (!nextName || nextName === oldName) return;
        arr[idx] = nextName;
        state.custody.transactions.forEach(t => { if (t.type === type && t.category === oldName) t.category = nextName; });
        ctx.save(); ctx.toast('تم تعديل البند وتحديث الحركات المرتبطة', 'success'); ctx.render();
      }));

      container.querySelectorAll('[data-del-cat]').forEach(b => b.addEventListener('click', () => {
        const [type, idxStr] = b.dataset.delCat.split(':');
        const idx = Number(idxStr);
        const arr = type === 'income' ? state.custody.categories.income : state.custody.categories.expense;
        const name = arr[idx];
        if (!confirm(`هل تريد حذف البند «${name}»؟`)) return;
        arr.splice(idx, 1); ctx.save(); ctx.toast('تم حذف البند', 'info'); ctx.render();
      }));
    } else if (tab === 'people') {
      container.querySelector('#cus-add-person').addEventListener('click', () => openPersonModal(null));
      container.querySelectorAll('[data-edit-person]').forEach(b => b.addEventListener('click', () => {
        const c = state.custody.custodians.find(x => x.id === b.dataset.editPerson);
        if (!c) return;
        if (c.pinHash && !ctx.ui.unlockedCustodians?.[c.id]) promptPinUnlock(c, () => openPersonModal(c));
        else openPersonModal(c);
      }));
      container.querySelectorAll('[data-del-person]').forEach(b => b.addEventListener('click', () => {
        if (state.custody.custodians.length <= 1) return ctx.toast('لا يمكن حذف آخر عهدة متبقية.', 'warning');
        const c = state.custody.custodians.find(x => x.id === b.dataset.delPerson);
        if (!c) return;
        const doDel = () => {
          if (!confirm(`تحذير: سيتم حذف العهدة «${c.name}» وجميع حركاتها. هل أنت متأكد؟`)) return;
          state.custody.custodians = state.custody.custodians.filter(x => x.id !== c.id);
          state.custody.transactions = state.custody.transactions.filter(t => t.custodianId !== c.id);
          if (state.custody.activeCustodianId === c.id) state.custody.activeCustodianId = state.custody.custodians[0].id;
          ctx.save(); ctx.toast('تم حذف العهدة', 'info'); ctx.render();
        };
        if (c.pinHash && !ctx.ui.unlockedCustodians?.[c.id]) promptPinUnlock(c, doDel);
        else doDel();
      }));
    }
  }

  // ---------- 4. SETTINGS & BACKUP ----------
  function renderSettings(container, ctx) {
    const state = ctx.getState();
    const c = state.company;
    const kb = global.CrcState.storageUsageKB();

    container.innerHTML = `
      <div class="grid-main-side">
        <div class="card">
          <div class="card-header"><div class="card-title">بيانات الشركة وتنسيق الطباعة</div></div>
          <div class="card-body">
            <div class="form-grid">
              <div class="form-group span-2"><label class="form-label">اسم الشركة / المؤسسة</label><input type="text" id="st-name" class="form-control" value="${U().esc(c.name)}" /></div>
              <div class="form-group"><label class="form-label">النشاط</label><input type="text" id="st-act" class="form-control" value="${U().esc(c.activity)}" /></div>
              <div class="form-group"><label class="form-label">العملة</label><input type="text" id="st-cur" class="form-control" value="${U().esc(c.currency || 'ر.س')}" /></div>
              <div class="form-group"><label class="form-label">الرقم الضريبي</label><input type="text" id="st-vat" class="form-control num" style="text-align:right;" value="${U().esc(c.vatNo)}" /></div>
              <div class="form-group"><label class="form-label">الهاتف</label><input type="text" id="st-phone" class="form-control" value="${U().esc(c.phone)}" /></div>
              <div class="form-group span-2"><label class="form-label">العنوان</label><input type="text" id="st-addr" class="form-control" value="${U().esc(c.address)}" /></div>
              <div class="form-group"><label class="form-label">شكل تزيين الاسم الافتراضي عند الطباعة</label>
                <select id="st-pstyle" class="form-control">
                  <option value="gold" ${c.printStyle === 'gold' ? 'selected' : ''}>1. إطار كلاسيكي مذهّب (ملكي)</option>
                  <option value="navy" ${c.printStyle === 'navy' ? 'selected' : ''}>2. رسمي كحلي وتيل (تنفيذي)</option>
                  <option value="emerald" ${c.printStyle === 'emerald' ? 'selected' : ''}>3. زمردي فاخر بحدود ذهبية</option>
                  <option value="burgundy" ${c.printStyle === 'burgundy' ? 'selected' : ''}>4. عنابي كلاسيكي (شهادة رسمية)</option>
                  <option value="slate" ${c.printStyle === 'slate' ? 'selected' : ''}>5. أردوازي عصري بخطوط هندسية</option>
                  <option value="mono" ${c.printStyle === 'mono' ? 'selected' : ''}>6. أبيض وأسود (اقتصادي للطابعة)</option>
                </select>
              </div>
              <div class="form-group"><label class="form-label">حد اعتبار العميل/الشركة خاملة (يوم)</label><input type="number" id="st-inact" class="form-control num" value="${state.sales.inactiveDays || 60}" /></div>
              <div class="form-group span-2"><label class="form-label">رفع شعار الشركة للطباعة</label><input type="file" id="st-logo" accept="image/*" class="form-control" /></div>
            </div>
            <button type="button" class="btn btn-primary mt-12" id="st-save">حفظ الإعدادات</button>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><div class="card-title">النسخ الاحتياطي وتطبيق MA PRO</div><span class="badge badge-info">${kb} KB</span></div>
          <div class="card-body fs-sm">
            <div class="flex-center gap-12 mb-12" style="padding:10px;background:var(--bg-muted);border-radius:8px;border:1px solid var(--border);justify-content:space-between;flex-wrap:wrap;">
              <div class="flex-center gap-12">
                <img src="icons/icon-192.png" alt="MA PRO" style="width:46px;height:46px;border-radius:10px;" />
                <div>
                  <div class="fw-700 text-navy">MA PRO (تطبيق ويب PWA) <span class="badge badge-teal">${U().esc(global.MA_PRO_VERSION || 'v7')}</span></div>
                  <div class="fs-xs text-muted">يحدّث النسخة فورًا بدون حذف التطبيق أو مسح بياناتك</div>
                </div>
              </div>
              <button type="button" class="btn btn-primary btn-sm" id="st-update-app">↻ تحديث التطبيق الآن</button>
            </div>
            <div style="padding:10px;background:#F0FAF9;border-radius:8px;border:1px solid #BEE5DF;margin-bottom:12px;">
              <div class="flex-between flex-wrap gap-8">
                <div>
                  <div class="fw-700 text-navy fs-xs">حسابك السحابي المتصل:</div>
                  <div class="fs-xs" dir="ltr" style="text-align:right;font-weight:700;color:var(--teal-dark);">${U().esc(global.MaCloud?.getAuthSummary?.().email || 'غير متصل')}</div>
                </div>
                <div class="flex gap-6 flex-wrap">
                  <button type="button" class="btn btn-teal btn-xs" id="st-cloud-upload">☁ رفع بياناتي الحالية للسحابة</button>
                  <button type="button" class="btn btn-secondary btn-xs" id="st-signout-btn">تسجيل الخروج</button>
                </div>
              </div>
            </div>
            <p class="mb-12 text-secondary">متوافق 100% مع نسخ <strong>JSON</strong> من نظام <strong>CRC الأصلي</strong>.</p>
            <div class="flex flex-wrap gap-8 mb-16">
              <button type="button" class="btn btn-primary btn-sm" id="st-exp-json">تحميل نسخة احتياطية JSON</button>
              <label class="btn btn-navy btn-sm" style="cursor:pointer;">استيراد JSON (يدعم CRC)<input type="file" id="st-imp-json" accept=".json" style="display:none;" /></label>
            </div>
            <hr style="border:none;border-top:1px solid var(--border);margin:14px 0;" />
            <div class="flex flex-wrap gap-8">
              <button type="button" class="btn btn-secondary btn-sm" id="st-load-demo">إعادة تحميل بيانات تجريبية</button>
              <button type="button" class="btn btn-danger-soft btn-sm" id="st-wipe">مسح الكل والبدء بملف فارغ</button>
            </div>
          </div>
        </div>
      </div>

      <div class="card mt-16">
        <div class="card-header">
          <div>
            <div class="card-title">مسح بيانات قسم محدد فقط</div>
            <div class="card-subtitle">امسح بيانات أي قسم بشكل مستقل دون التأثير على باقي الأقسام</div>
          </div>
        </div>
        <div class="card-body">
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;">
            <div style="padding:12px;border:1px solid var(--border);border-radius:10px;background:var(--bg-muted);display:flex;flex-direction:column;justify-content:space-between;gap:10px;">
              <div>
                <div class="fw-700 text-navy">فواتير المبيعات</div>
                <div class="fs-xs text-muted">${(state.sales.invoices || []).length} فاتورة حاليًا</div>
              </div>
              <button type="button" class="btn btn-danger-soft btn-sm" id="st-clear-invoices">مسح الفواتير فقط</button>
            </div>
            <div style="padding:12px;border:1px solid var(--border);border-radius:10px;background:var(--bg-muted);display:flex;flex-direction:column;justify-content:space-between;gap:10px;">
              <div>
                <div class="fw-700 text-navy">عروض الأسعار</div>
                <div class="fs-xs text-muted">${(state.sales.quotations || []).length} عرض سعر حاليًا</div>
              </div>
              <button type="button" class="btn btn-danger-soft btn-sm" id="st-clear-quotes">مسح عروض الأسعار فقط</button>
            </div>
            <div style="padding:12px;border:1px solid var(--border);border-radius:10px;background:var(--bg-muted);display:flex;flex-direction:column;justify-content:space-between;gap:10px;">
              <div>
                <div class="fw-700 text-navy">العهد النقدية (الحركات)</div>
                <div class="fs-xs text-muted">${(state.custody.transactions || []).length} حركة عهدة حاليًا</div>
              </div>
              <button type="button" class="btn btn-danger-soft btn-sm" id="st-clear-custody">مسح حركات العهد فقط</button>
            </div>
            <div style="padding:12px;border:1px solid var(--border);border-radius:10px;background:var(--bg-muted);display:flex;flex-direction:column;justify-content:space-between;gap:10px;">
              <div>
                <div class="fw-700 text-navy">الموردون (العمليات)</div>
                <div class="fs-xs text-muted">${(state.suppliers.operations || []).length} عملية مورد حاليًا</div>
              </div>
              <button type="button" class="btn btn-danger-soft btn-sm" id="st-clear-suppliers">مسح بيانات الموردين فقط</button>
            </div>
          </div>
        </div>
      </div>
    `;

    container.querySelector('#st-save').addEventListener('click', () => {
      c.name = container.querySelector('#st-name').value.trim();
      c.activity = container.querySelector('#st-act').value.trim();
      c.currency = container.querySelector('#st-cur').value.trim() || 'ر.س';
      c.vatNo = container.querySelector('#st-vat').value.trim();
      c.phone = container.querySelector('#st-phone').value.trim();
      c.address = container.querySelector('#st-addr').value.trim();
      c.printStyle = container.querySelector('#st-pstyle').value;
      state.sales.inactiveDays = Math.max(1, Number(container.querySelector('#st-inact').value) || 60);
      ctx.save(); ctx.toast('تم حفظ الإعدادات بنجاح', 'success'); ctx.render();
    });

    container.querySelector('#st-logo').addEventListener('change', e => {
      const f = e.target.files[0]; if (!f) return;
      const r = new FileReader();
      r.onload = () => { c.logo = r.result; ctx.save(); ctx.toast('تم رفع الشعار', 'success'); ctx.render(); };
      r.readAsDataURL(f);
    });

    const stUpd = container.querySelector('#st-update-app');
    if (stUpd) stUpd.addEventListener('click', () => {
      if (typeof global.maProCheckAndUpdate === 'function') global.maProCheckAndUpdate();
      else location.reload();
    });

    container.querySelector('#st-exp-json').addEventListener('click', () => {
      U().exportJSON(`ma-pro-backup-${U().todayISO()}.json`, state);
      ctx.toast('تم تحميل النسخة الاحتياطية JSON', 'success');
    });

    container.querySelector('#st-imp-json').addEventListener('change', e => {
      const f = e.target.files[0]; if (!f) return;
      const r = new FileReader();
      r.onload = () => {
        try {
          const parsed = JSON.parse(r.result);
          ctx.setState(global.CrcState.normalizeState(parsed));
          ctx.save();
          ctx.toast('تم استيراد وترقية البيانات بنجاح!', 'success');
          ctx.navigate('sales-merge');
        } catch (err) { ctx.toast('ملف JSON غير صالح: ' + err.message, 'error'); }
      };
      r.readAsText(f);
    });

    container.querySelector('#st-load-demo').addEventListener('click', () => {
      if (!confirm('سيتم استبدال البيانات الحالية ببيانات تجريبية؟')) return;
      ctx.setState(global.CrcDemo.createDemoState());
      ctx.save(); ctx.toast('تم تحميل البيانات التجريبية', 'success'); ctx.navigate('sales-dash');
    });

    container.querySelector('#st-wipe').addEventListener('click', () => {
      if (!confirm('تحذير: سيتم مسح جميع البيانات الحالية. متابعة؟')) return;
      ctx.setState(global.CrcState.createDefaultState());
      ctx.save(); ctx.toast('تم تصفير البيانات', 'info'); ctx.navigate('sales-import');
    });

    container.querySelector('#st-clear-invoices').addEventListener('click', () => {
      const cnt = (state.sales.invoices || []).length;
      if (!cnt) return ctx.toast('سجل الفواتير فارغ بالفعل.', 'info');
      if (!confirm(`تحذير: سيتم مسح جميع فواتير المبيعات (${cnt} فاتورة) فقط دون المساس بباقي الأقسام. متابعة؟`)) return;
      state.sales.invoices = []; ctx.save(); ctx.toast('تم مسح فواتير المبيعات بنجاح', 'success'); ctx.render();
    });

    container.querySelector('#st-clear-quotes').addEventListener('click', () => {
      const cnt = (state.sales.quotations || []).length;
      if (!cnt) return ctx.toast('عروض الأسعار فارغة بالفعل.', 'info');
      if (!confirm(`تحذير: سيتم مسح جميع عروض الأسعار (${cnt} عرض سعر) فقط دون المساس بباقي الأقسام. متابعة؟`)) return;
      state.sales.quotations = []; ctx.save(); ctx.toast('تم مسح عروض الأسعار بنجاح', 'success'); ctx.render();
    });

    container.querySelector('#st-clear-custody').addEventListener('click', () => {
      const locked = (state.custody.custodians || []).filter(c => c.pinHash && !ctx.ui.unlockedCustodians?.[c.id]);
      if (locked.length) {
        return ctx.toast(`يوجد عهدة محمية بكلمة سر (${locked[0].name}) — افتحها من صفحة العهد أولاً قبل المسح.`, 'warning');
      }
      const cnt = (state.custody.transactions || []).length;
      if (!cnt) return ctx.toast('حركات العهد فارغة بالفعل.', 'info');
      if (!confirm(`تحذير: سيتم مسح جميع حركات العهد النقدية (${cnt} حركة) فقط دون المساس بباقي الأقسام. متابعة؟`)) return;
      state.custody.transactions = []; ctx.save(); ctx.toast('تم مسح حركات العهد بنجاح', 'success'); ctx.render();
    });

    container.querySelector('#st-clear-suppliers').addEventListener('click', () => {
      const cnt = (state.suppliers.operations || []).length;
      if (!cnt) return ctx.toast('بيانات الموردين فارغة بالفعل.', 'info');
      if (!confirm(`تحذير: سيتم مسح جميع عمليات الموردين (${cnt} عملية) فقط دون المساس بباقي الأقسام. متابعة؟`)) return;
      state.suppliers.operations = [];
      ctx.ui.supSelectedKeys = [];
      ctx.save(); ctx.toast('تم مسح بيانات الموردين بنجاح', 'success'); ctx.render();
    });

    const cloudUpBtn = container.querySelector('#st-cloud-upload');
    if (cloudUpBtn) cloudUpBtn.addEventListener('click', async () => {
      if (!global.MaCloud) return ctx.toast('الوحدة السحابية غير متوفرة.', 'error');
      cloudUpBtn.disabled = true;
      cloudUpBtn.textContent = 'جاري الرفع إلى السحابة...';
      try {
        const n = await global.MaCloud.uploadAllState(state);
        ctx.toast(`تم رفع ومزامنة ${n} سجل سحابيًا بنجاح!`, 'success');
      } catch (err) {
        ctx.toast('فشل الرفع السحابي: ' + (err?.message || err), 'error');
      } finally {
        cloudUpBtn.disabled = false;
        cloudUpBtn.textContent = '☁ رفع بياناتي الحالية للسحابة';
      }
    });

    const stSignOutBtn = container.querySelector('#st-signout-btn');
    if (stSignOutBtn) stSignOutBtn.addEventListener('click', async () => {
      if (global.MaCloud) await global.MaCloud.signOut();
    });
  }

  // ---------- 5. TEAM & GRANULAR PERMISSIONS MANAGEMENT (Admin Only) ----------
  function renderTeam(container, ctx) {
    const cloud = global.MaCloud;
    const me = cloud ? cloud.getAuthSummary() : { isOwnerAdmin: false, role: 'viewer', uid: '' };
    if (!cloud || me.role !== 'admin') {
      container.innerHTML = `<div class="card"><div class="card-body empty-state" style="padding:48px 20px;">
        <div style="font-size:2.2rem;margin-bottom:8px;">🔒</div>
        <h3 class="text-navy">هذه الصفحة مخصصة للأدمن فقط</h3>
        <p class="fs-sm text-muted">تواصل مع الأدمن إذا كنت بحاجة لصلاحيات إدارة الأعضاء.</p>
      </div></div>`;
      return;
    }

    const filterMode = ctx.ui.teamFilter || 'all'; // all | pending | active
    const roleLabel = (role, isOwner) => {
      if (isOwner) return '<span class="badge badge-info">👑 مالك النظام (أدمن)</span>';
      if (role === 'admin') return '<span class="badge badge-teal">أدمن (تحكم كامل)</span>';
      if (role === 'editor' || role === 'member') return '<span class="badge badge-success">إضافة بيانات</span>';
      return '<span class="badge badge-warning">مشاهدة التقارير فقط</span>';
    };

    container.innerHTML = `
      <div class="card mb-12">
        <div class="card-body flex-between flex-wrap gap-8">
          <div>
            <div class="fw-700 text-navy" style="font-size:1.05rem;">إدارة جميع الأعضاء وتحديد الصلاحيات</div>
            <div class="fs-xs text-muted">اضغط <strong>«✓ قبول العضو»</strong> للموافقة على العضو الجديد مع اختيار صلاحيته: <strong>إضافة بيانات</strong> أو <strong>مشاهدة التقارير فقط</strong> أو <strong>أدمن</strong>.</div>
          </div>
          <div class="flex gap-6 flex-wrap">
            <button type="button" class="btn ${filterMode === 'all' ? 'btn-navy' : 'btn-secondary'} btn-sm" data-team-filter="all">جميع الأعضاء</button>
            <button type="button" class="btn ${filterMode === 'pending' ? 'btn-navy' : 'btn-secondary'} btn-sm" data-team-filter="pending">بانتظار القبول</button>
            <button type="button" class="btn ${filterMode === 'active' ? 'btn-navy' : 'btn-secondary'} btn-sm" data-team-filter="active">المفعّلون</button>
            <button type="button" class="btn btn-primary btn-sm" id="team-refresh-btn">↻ تحديث</button>
          </div>
        </div>
      </div>
      <div id="team-kpis" class="kpi-grid"></div>
      <div class="card">
        <div class="card-body p-0">
          <div class="table-wrap" id="team-table-wrap">
            <div class="empty-state">جاري تحميل قائمة الأعضاء من السحابة...</div>
          </div>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-team-filter]').forEach(b => b.addEventListener('click', () => {
      ctx.ui.teamFilter = b.dataset.teamFilter;
      ctx.render();
    }));

    const loadAndDraw = async () => {
      const kpiEl = container.querySelector('#team-kpis');
      const wrap = container.querySelector('#team-table-wrap');
      if (!kpiEl || !wrap) return;
      try {
        const members = await cloud.listMembers();
        const pendingCnt = members.filter(m => !m.active).length;
        const adminCnt = members.filter(m => m.active && m.role === 'admin').length;
        const editorCnt = members.filter(m => m.active && (m.role === 'editor' || m.role === 'member')).length;
        const viewerCnt = members.filter(m => m.active && m.role === 'viewer').length;

        const shown = members.filter(m => {
          if (filterMode === 'pending') return !m.active;
          if (filterMode === 'active') return Boolean(m.active);
          return true;
        });

        kpiEl.innerHTML = `
          <div class="kpi-card accent-navy"><div class="kpi-label">إجمالي الأعضاء</div><div class="kpi-value">${members.length}</div></div>
          <div class="kpi-card accent-amber"><div class="kpi-label">بانتظار القبول</div><div class="kpi-value text-warning">${pendingCnt}</div></div>
          <div class="kpi-card accent-teal"><div class="kpi-label">أدمن</div><div class="kpi-value text-teal">${adminCnt}</div></div>
          <div class="kpi-card accent-emerald"><div class="kpi-label">إضافة بيانات</div><div class="kpi-value text-success">${editorCnt}</div></div>
          <div class="kpi-card accent-navy"><div class="kpi-label">مشاهدة التقارير فقط</div><div class="kpi-value">${viewerCnt}</div></div>
        `;

        wrap.innerHTML = `
          <table class="data-table">
            <thead><tr><th>العضو</th><th>البريد الإلكتروني</th><th>الصلاحية الحالية</th><th>الحالة</th><th class="center">قبول وتحديد الصلاحية / إجراءات</th></tr></thead>
            <tbody>
              ${shown.length === 0 ? '<tr><td colspan="5" class="empty-state">لا توجد حسابات مطابقة للتصفية الحالية.</td></tr>' :
                shown.map(m => {
                  const isOwner = Boolean(m.isOwnerAdmin);
                  const isSelf = m.uid === me.uid;
                  const normRole = cloud.normalizeRole ? cloud.normalizeRole(m.role) : m.role;
                  const statusBadge = m.active
                    ? '<span class="badge badge-success">مفعّل</span>'
                    : '<span class="badge badge-warning">⏳ بانتظار القبول</span>';
                  const safeAvatar = (m.photoURL && /^https?:\/\//i.test(m.photoURL)) ? m.photoURL : 'icons/icon-192.png';
                  return `<tr style="${!m.active ? 'background:rgba(178,106,14,0.05);' : ''}">
                    <td>
                      <div style="display:flex;align-items:center;gap:10px;">
                        <img src="${U().esc(safeAvatar)}" alt="" class="member-row-avatar" />
                        <div>
                          <div class="fw-700">${U().esc(m.displayName || 'مستخدم')} ${isSelf ? '<span class="fs-xs text-muted">(أنت)</span>' : ''}</div>
                        </div>
                      </div>
                    </td>
                    <td dir="ltr" style="text-align:right;font-size:0.82rem;">${m.email ? U().esc(m.email) : '<span class="fs-xs text-warning">بريد غير مؤكد بعد</span>'}</td>
                    <td>${roleLabel(normRole, isOwner)}</td>
                    <td>${statusBadge}</td>
                    <td class="center">
                      ${isOwner ? '<span class="fs-xs text-muted">محمي بالكامل</span>' : `
                        <div class="action-btns" style="flex-wrap:wrap;justify-content:center;">
                          <select class="form-control input-sm member-role-sel" data-role-for="${U().esc(m.uid)}" style="width:160px;height:28px;font-size:0.78rem;padding:2px 6px;">
                            <option value="viewer" ${normRole === 'viewer' ? 'selected' : ''}>مشاهدة التقارير فقط</option>
                            <option value="editor" ${normRole === 'editor' ? 'selected' : ''}>إضافة وتعديل البيانات</option>
                            <option value="admin" ${normRole === 'admin' ? 'selected' : ''}>أدمن (تحكم كامل)</option>
                          </select>
                          ${!m.active ? `
                            <button type="button" class="btn btn-success-soft btn-xs" data-approve-member="${U().esc(m.uid)}" style="font-weight:800;">✓ قبول العضو</button>
                          ` : `
                            <button type="button" class="btn btn-primary btn-xs" data-save-role="${U().esc(m.uid)}">حفظ الصلاحية</button>
                            <button type="button" class="btn btn-secondary btn-xs" data-toggle-active="${U().esc(m.uid)}" data-next-active="0">إيقاف</button>
                          `}
                          ${!isSelf ? `<button type="button" class="btn btn-danger-soft btn-xs" data-del-member="${U().esc(m.uid)}" data-member-name="${U().esc(m.displayName || m.email || '')}">حذف</button>` : ''}
                        </div>
                      `}
                    </td>
                  </tr>`;
                }).join('')}
            </tbody>
          </table>
        `;

        const getPickedRole = (uid) => {
          const sel = wrap.querySelector(`[data-role-for="${CSS.escape(uid)}"]`);
          return sel ? sel.value : 'viewer';
        };

        wrap.querySelectorAll('[data-approve-member]').forEach(b => b.addEventListener('click', async () => {
          const uid = b.dataset.approveMember;
          const role = getPickedRole(uid);
          const roleText = role === 'admin' ? 'أدمن' : role === 'editor' ? 'إضافة بيانات' : 'مشاهدة التقارير فقط';
          try {
            await cloud.approveMember(uid, role);
            ctx.toast(`تم قبول العضو وتعيين صلاحيته: «${roleText}»`, 'success');
            loadAndDraw();
          } catch (err) {
            ctx.toast('تعذر قبول العضو: ' + (err?.message || err), 'error');
          }
        }));

        wrap.querySelectorAll('[data-save-role]').forEach(b => b.addEventListener('click', async () => {
          const uid = b.dataset.saveRole;
          const role = getPickedRole(uid);
          const roleText = role === 'admin' ? 'أدمن' : role === 'editor' ? 'إضافة بيانات' : 'مشاهدة التقارير فقط';
          try {
            await cloud.setMemberRole(uid, role);
            ctx.toast(`تم تحديث الصلاحية إلى «${roleText}»`, 'success');
            loadAndDraw();
          } catch (err) {
            ctx.toast('تعذر تغيير الصلاحية: ' + (err?.message || err), 'error');
          }
        }));

        wrap.querySelectorAll('[data-toggle-active]').forEach(b => b.addEventListener('click', async () => {
          const uid = b.dataset.toggleActive;
          const next = b.dataset.nextActive === '1';
          try {
            await cloud.setMemberActive(uid, next);
            ctx.toast(next ? 'تم تفعيل العضو بنجاح' : 'تم إيقاف العضو بنجاح', 'success');
            loadAndDraw();
          } catch (err) {
            ctx.toast('تعذر تحديث الحالة: ' + (err?.message || err), 'error');
          }
        }));

        wrap.querySelectorAll('[data-del-member]').forEach(b => b.addEventListener('click', async () => {
          if (!confirm(`هل تريد حذف العضو «${b.dataset.memberName}» نهائيًا؟`)) return;
          try {
            await cloud.deleteMember(b.dataset.delMember);
            ctx.toast('تم حذف العضو بنجاح', 'success');
            loadAndDraw();
          } catch (err) {
            ctx.toast('تعذر حذف العضو: ' + (err?.message || err), 'error');
          }
        }));
      } catch (err) {
        wrap.innerHTML = `<div class="empty-state text-danger">تعذر تحميل الأعضاء: ${U().esc(err?.message || err)}</div>`;
      }
    };

    container.querySelector('#team-refresh-btn').addEventListener('click', loadAndDraw);
    loadAndDraw();
  }

  global.CrcOtherUI = { renderOverview, renderSuppliers, renderCustody, renderSettings, renderTeam, computeSuppliers, computeCustodySummary, hashPin };
})(window);
