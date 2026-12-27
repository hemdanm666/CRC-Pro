/* ============================================================================
   CRC Pro - Overview, Suppliers (Full CRUD + CSV Import + Reports),
   Custody V2 (Full CRUD + Categories Manager + Custodians Manager + CSV),
   and Settings (CRC-Backup Compatible + App Icon)
   ============================================================================ */

(function (global) {
  'use strict';

  const U = () => global.CrcUtils;
  const R = () => global.CrcRepEngine;
  const P = () => global.CrcPrint;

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
            <div class="kpi-card accent-crimson"><div class="kpi-label">المستحق على العملاء</div><div class="kpi-value text-danger">${U().fmtMoney(sm.totalRemainingDueOnly !== undefined ? sm.totalRemainingDueOnly : sm.totalRemaining, cur)}</div><div class="kpi-sub"><span>متأخر: ${U().fmtNum(sm.overdueAmount)}</span></div></div>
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

  // ---------- 2. SUPPLIERS (FULL CRUD + CSV IMPORT + FILTERED REPORT) ----------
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
              <div class="card-subtitle">يدعم العربية (UTF-8 / Windows-1256)، ويدعم تنسيق عمودين (مدين/مشتريات + دائن/مسدد) أو عمود واحد (المبلغ + النوع)</div>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" id="sup-dl-tpl">تحميل نموذج CSV جاهز</button>
          </div>
          <div class="card-body">
            <div class="form-grid-3 mb-12">
              <div class="form-group">
                <label class="form-label">وضع الاستيراد</label>
                <select id="sup-imp-mode" class="form-control">
                  <option value="append">إضافة على العمليات الحالية</option>
                  <option value="replace">استبدال كل عمليات الموردين بالكامل</option>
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
                <input type="search" id="sup-search" class="form-control input-sm" style="min-width:200px;" placeholder="بحث باسم المورد أو المرجع..." value="${U().esc(ctx.ui.supSearch || '')}" />
                <select id="sup-status" class="form-control input-sm" style="width:140px;">
                  <option value="all" ${supStatus === 'all' ? 'selected' : ''}>كل الموردين</option>
                  <option value="debt" ${supStatus === 'debt' ? 'selected' : ''}>عليهم مديونية فقط</option>
                  <option value="settled" ${supStatus === 'settled' ? 'selected' : ''}>مسدد بالكامل</option>
                </select>
                <input type="date" id="sup-from" class="form-control input-sm" style="width:136px;" value="${U().esc(supFrom)}" title="من تاريخ" />
                <input type="date" id="sup-to" class="form-control input-sm" style="width:136px;" value="${U().esc(supTo)}" title="إلى تاريخ" />
              </div>
              <div class="toolbar-group">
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

    // Tab switches
    container.querySelectorAll('[data-sup-tab]').forEach(b => b.addEventListener('click', () => { ctx.ui.supTab = b.dataset.supTab; ctx.render(); }));

    if (tab === 'import') {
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
        ctx.ui.supTab = 'list';
        ctx.save();
        ctx.toast(`تم استيراد ${imported.length} حركة مورد (استبعاد ${skipped} صف)`, 'success');
        ctx.render();
      });
      return;
    }

    // List/Ops filters & actions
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

  // ---------- 3. CUSTODY V2 (FULL EDIT / ADD / DELETE + CATEGORIES + CUSTODIANS) ----------
  function renderCustody(container, ctx) {
    const state = ctx.getState();
    const cur = state.company.currency || 'ر.س';
    const tab = ctx.ui.cusTab || 'ledger';
    const cus = computeCustodySummary(state);
    const activeId = state.custody.activeCustodianId || cus.byCust[0]?.id;
    const active = cus.byCust.find(c => c.id === activeId) || cus.byCust[0];

    const q = U().normalizeArabic(ctx.ui.cusSearch || '');
    const fType = ctx.ui.cusType || 'all';
    const fCat = ctx.ui.cusCat || 'all';
    const txs = (state.custody.transactions || [])
      .filter(t => !active || t.custodianId === active.id)
      .filter(t => fType === 'all' || t.type === fType)
      .filter(t => fCat === 'all' || U().normalizeArabic(t.category || '') === U().normalizeArabic(fCat))
      .filter(t => !q || U().normalizeArabic(t.party || '').includes(q) || U().normalizeArabic(t.notes || '').includes(q) || U().normalizeArabic(t.category || '').includes(q))
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    const expCats = state.custody.categories.expense || [];
    const incCats = state.custody.categories.income || [];
    const allCats = [...new Set([...expCats, ...incCats])];

    container.innerHTML = `
      <div class="tabs">
        <button type="button" class="tab-btn ${tab === 'ledger' ? 'active' : ''}" data-cus-tab="ledger">كشف العهدة والحركات</button>
        <button type="button" class="tab-btn ${tab === 'categories' ? 'active' : ''}" data-cus-tab="categories">إدارة البنود والتصنيفات (${expCats.length + incCats.length})</button>
        <button type="button" class="tab-btn ${tab === 'people' ? 'active' : ''}" data-cus-tab="people">إدارة الأشخاص والعهد (${cus.byCust.length})</button>
      </div>

      ${tab === 'ledger' ? `
        <div class="kpi-grid">
          ${cus.byCust.map(c => `
            <div class="kpi-card ${c.id === active?.id ? 'accent-teal' : 'accent-navy'} clickable" data-pick-cust="${U().esc(c.id)}">
              <div class="kpi-label">${U().esc(c.name)} ${c.id === active?.id ? '<span class="badge badge-teal">نشطة</span>' : ''}</div>
              <div class="kpi-value ${c.balance >= 0 ? 'text-teal' : 'text-danger'}">${U().fmtMoney(c.balance, cur)}</div>
              <div class="kpi-sub"><span>وارد: ${U().fmtNum(c.income)}</span><span>مصروف: ${U().fmtNum(c.expense)}</span></div>
            </div>
          `).join('')}
        </div>

        <div class="toolbar">
          <div class="toolbar-group">
            <input type="search" id="cus-q" class="form-control input-sm" style="width:185px;" placeholder="بحث بالبند / الجهة / البيان..." value="${U().esc(ctx.ui.cusSearch || '')}" />
            <select id="cus-type" class="form-control input-sm" style="width:120px;">
              <option value="all" ${fType === 'all' ? 'selected' : ''}>كل الحركات</option>
              <option value="expense" ${fType === 'expense' ? 'selected' : ''}>مصروفات</option>
              <option value="income" ${fType === 'income' ? 'selected' : ''}>إيراد / تغذية</option>
            </select>
            <select id="cus-cat" class="form-control input-sm" style="width:155px;">
              <option value="all" ${fCat === 'all' ? 'selected' : ''}>جميع البنود</option>
              ${allCats.map(ct => `<option value="${U().esc(ct)}" ${fCat === ct ? 'selected' : ''}>${U().esc(ct)}</option>`).join('')}
            </select>
          </div>
          <div class="toolbar-group">
            <button type="button" class="btn btn-secondary btn-sm" id="cus-csv">تصدير CSV</button>
            <button type="button" class="btn btn-secondary btn-sm" id="cus-print">طباعة الكشف</button>
            <button type="button" class="btn btn-primary btn-sm" id="cus-add-tx">+ حركة جديدة</button>
          </div>
        </div>

        <div class="card">
          <div class="card-body p-0">
            <div class="table-wrap">
              <table class="data-table">
                <thead><tr><th>التاريخ</th><th>النوع</th><th>البند / التصنيف</th><th>الجهة</th><th class="num">المبلغ</th><th>ملاحظات</th><th class="center">تعديل / حذف</th></tr></thead>
                <tbody>
                  ${txs.length === 0 ? '<tr><td colspan="7" class="empty-state">لا توجد حركات مطابقة على هذه العهدة.</td></tr>' :
                    txs.map(t => `<tr>
                      <td class="num" style="text-align:right;">${U().esc(t.date)}</td>
                      <td>${t.type === 'income' ? '<span class="badge badge-success">إيراد / تغذية</span>' : '<span class="badge badge-danger">مصروف</span>'}</td>
                      <td class="fw-600">${U().esc(t.category || '-')}</td>
                      <td>${U().esc(t.party || '-')}</td>
                      <td class="num fw-700 ${t.type === 'income' ? 'text-success' : 'text-danger'}">${U().fmtMoney(t.amount, cur)}</td>
                      <td>${U().esc(t.notes || '')}</td>
                      <td class="center">
                        <div class="action-btns">
                          <button type="button" class="btn btn-secondary btn-xs" data-edit-tx="${U().esc(t.id)}">تعديل</button>
                          <button type="button" class="btn btn-danger-soft btn-xs" data-del-tx="${U().esc(t.id)}">حذف</button>
                        </div>
                      </td>
                    </tr>`).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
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
          <div class="toolbar-group"><span class="form-hint">يمكنك إضافة، تعديل، أو حذف أي شخص أو عهدة وتعديل الرصيد الافتتاحي بحرية كاملة.</span></div>
          <div class="toolbar-group"><button type="button" class="btn btn-primary btn-sm" id="cus-add-person">+ إضافة عهدة / شخص جديد</button></div>
        </div>
        <div class="card">
          <div class="card-body p-0">
            <div class="table-wrap">
              <table class="data-table">
                <thead><tr><th>اسم العهدة / الشخص</th><th>الدور / القسم</th><th class="num">الافتتاحي</th><th class="num">الإيرادات</th><th class="num">المصروفات</th><th class="num">الرصيد المتاح</th><th class="center">إجراءات</th></tr></thead>
                <tbody>
                  ${cus.byCust.map(c => `<tr>
                    <td class="fw-700 text-navy">${U().esc(c.name)} ${c.id === active?.id ? '<span class="badge badge-teal">نشطة</span>' : ''}</td>
                    <td>${U().esc([c.role, c.department].filter(Boolean).join(' • ') || '-')}</td>
                    <td class="num">${U().fmtNum(c.openingBalance || 0)}</td>
                    <td class="num text-success">${U().fmtNum(c.income)}</td>
                    <td class="num text-danger">${U().fmtNum(c.expense)}</td>
                    <td class="num fw-700 ${c.balance >= 0 ? 'text-teal' : 'text-danger'}">${U().fmtMoney(c.balance, cur)}</td>
                    <td class="center">
                      <div class="action-btns">
                        <button type="button" class="btn btn-secondary btn-xs" data-edit-person="${U().esc(c.id)}">تعديل</button>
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

    const openTxModal = (editTx = null) => {
      const defType = editTx?.type || 'expense';
      const buildCatOpts = (tp, selVal = '') => {
        const list = tp === 'income' ? incCats : expCats;
        return list.map(ct => `<option value="${U().esc(ct)}" ${ct === selVal ? 'selected' : ''}>${U().esc(ct)}</option>`).join('');
      };
      ctx.openModal({
        title: editTx ? 'تعديل حركة العهدة' : `إضافة حركة على ${active?.name || 'العهدة'}`,
        bodyHtml: `<div class="form-grid">
          <div class="form-group"><label class="form-label">النوع</label><select id="tx-type" class="form-control"><option value="expense" ${defType === 'expense' ? 'selected' : ''}>مصروف</option><option value="income" ${defType === 'income' ? 'selected' : ''}>إيراد / تغذية</option></select></div>
          <div class="form-group"><label class="form-label">التاريخ</label><input type="date" id="tx-date" class="form-control" value="${U().esc(editTx?.date || U().todayISO())}" /></div>
          <div class="form-group"><label class="form-label">البند / التصنيف</label><select id="tx-cat-sel" class="form-control">${buildCatOpts(defType, editTx?.category || '')}</select></div>
          <div class="form-group"><label class="form-label">أو اكتب بندًا جديدًا</label><input type="text" id="tx-cat-new" class="form-control" placeholder="اختياري — يُضاف تلقائيًا للبنود" /></div>
          <div class="form-group"><label class="form-label">المبلغ *</label><input type="number" step="0.01" id="tx-amt" class="form-control num" value="${editTx?.amount || ''}" /></div>
          <div class="form-group"><label class="form-label">الجهة / المستفيد</label><input type="text" id="tx-party" class="form-control" value="${U().esc(editTx?.party || '')}" /></div>
          <div class="form-group span-2"><label class="form-label">ملاحظات / بيان</label><input type="text" id="tx-notes" class="form-control" value="${U().esc(editTx?.notes || '')}" /></div>
        </div>`,
        footerHtml: `<button type="button" class="btn btn-secondary" data-close-modal>إلغاء</button><button type="button" class="btn btn-primary" id="tx-save">${editTx ? 'حفظ التعديلات' : 'إضافة الحركة'}</button>`,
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
            const data = { date: modal.querySelector('#tx-date').value, type: tp, category, party: modal.querySelector('#tx-party').value.trim(), amount, notes: modal.querySelector('#tx-notes').value.trim() };
            if (editTx) Object.assign(editTx, data);
            else state.custody.transactions.push({ id: U().uid('tx'), custodianId: active.id, ...data });
            ctx.save(); ctx.closeModal(); ctx.toast(editTx ? 'تم تعديل الحركة بنجاح' : 'تمت إضافة الحركة بنجاح', 'success'); ctx.render();
          });
        }
      });
    };

    const openPersonModal = (editCust = null) => {
      ctx.openModal({
        title: editCust ? `تعديل بيانات العهدة: ${editCust.name}` : 'إنشاء عهدة / أمين عهدة جديد',
        bodyHtml: `<div class="form-grid">
          <div class="form-group"><label class="form-label">الاسم *</label><input type="text" id="cp-name" class="form-control" value="${U().esc(editCust?.name || '')}" /></div>
          <div class="form-group"><label class="form-label">الوظيفة / الصفة</label><input type="text" id="cp-role" class="form-control" value="${U().esc(editCust?.role || '')}" /></div>
          <div class="form-group"><label class="form-label">الرصيد الافتتاحي</label><input type="number" step="0.01" id="cp-open" class="form-control num" value="${editCust?.openingBalance ?? 0}" /></div>
          <div class="form-group"><label class="form-label">تاريخ الافتتاح</label><input type="date" id="cp-date" class="form-control" value="${U().esc(editCust?.openingDate || U().todayISO())}" /></div>
          <div class="form-group"><label class="form-label">القسم</label><input type="text" id="cp-dept" class="form-control" value="${U().esc(editCust?.department || '')}" /></div>
          <div class="form-group"><label class="form-label">الهاتف</label><input type="text" id="cp-phone" class="form-control" value="${U().esc(editCust?.phone || '')}" /></div>
        </div>`,
        footerHtml: `<button type="button" class="btn btn-secondary" data-close-modal>إلغاء</button><button type="button" class="btn btn-primary" id="cp-save">${editCust ? 'حفظ التعديل' : 'إنشاء'}</button>`,
        onMount: (modal) => modal.querySelector('#cp-save').addEventListener('click', () => {
          const name = U().cleanDisplay(modal.querySelector('#cp-name').value);
          if (!name) return ctx.toast('أدخل اسم العهدة', 'error');
          const data = {
            name,
            role: modal.querySelector('#cp-role').value.trim(),
            openingBalance: U().round2(Number(modal.querySelector('#cp-open').value) || 0),
            openingDate: modal.querySelector('#cp-date').value || U().todayISO(),
            department: modal.querySelector('#cp-dept').value.trim(),
            phone: modal.querySelector('#cp-phone').value.trim()
          };
          if (editCust) Object.assign(editCust, data);
          else {
            const id = U().uid('cust');
            state.custody.custodians.push({ id, ...data });
            state.custody.activeCustodianId = id;
          }
          ctx.save(); ctx.closeModal(); ctx.toast(editCust ? 'تم تعديل العهدة بنجاح' : 'تمت إضافة العهدة بنجاح', 'success'); ctx.render();
        })
      });
    };

    if (tab === 'ledger') {
      container.querySelectorAll('[data-pick-cust]').forEach(el => el.addEventListener('click', () => { state.custody.activeCustodianId = el.dataset.pickCust; ctx.save(); ctx.render(); }));
      container.querySelector('#cus-q').addEventListener('input', e => { ctx.ui.cusSearch = e.target.value; ctx.render(); });
      container.querySelector('#cus-type').addEventListener('change', e => { ctx.ui.cusType = e.target.value; ctx.render(); });
      container.querySelector('#cus-cat').addEventListener('change', e => { ctx.ui.cusCat = e.target.value; ctx.render(); });
      container.querySelector('#cus-add-tx').addEventListener('click', () => openTxModal(null));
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
        U().exportCSV(`custody-${U().todayISO()}.csv`, ['التاريخ', 'النوع', 'البند', 'الجهة', 'المبلغ', 'ملاحظات'],
          txs.map(t => [t.date, t.type === 'income' ? 'تغذية' : 'مصروف', t.category, t.party, t.amount, t.notes]));
        ctx.toast('تم تصدير كشف العهدة', 'success');
      });
      container.querySelector('#cus-print').addEventListener('click', () => {
        const bodyHtml = `<table><thead><tr><th>التاريخ</th><th>النوع</th><th>البند</th><th>الجهة</th><th class="num">المبلغ</th><th>ملاحظات</th></tr></thead><tbody>${txs.map(t => `<tr><td class="num" style="text-align:right;">${U().esc(t.date)}</td><td>${t.type === 'income' ? 'تغذية' : 'مصروف'}</td><td>${U().esc(t.category || '-')}</td><td>${U().esc(t.party || '-')}</td><td class="num">${U().fmtNum(t.amount)}</td><td>${U().esc(t.notes || '')}</td></tr>`).join('')}</tbody></table>`;
        P().openPrintPreview({
          state, reportTitle: `كشف العهدة: ${active?.name || ''}`, periodLabel: 'كل الفترات',
          kpis: [{ label: 'الافتتاحي', value: U().fmtMoney(active?.openingBalance || 0, cur) }, { label: 'الإيرادات', value: U().fmtMoney(active?.income || 0, cur) }, { label: 'المصروفات', value: U().fmtMoney(active?.expense || 0, cur) }, { label: 'الرصيد المتاح', value: U().fmtMoney(active?.balance || 0, cur) }],
          bodyHtml, openModalFn: ctx.openModal, closeModalFn: ctx.closeModal
        });
      });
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
        ctx.save(); ctx.toast('تم تعديل البند وتحديث جميع الحركات المرتبطة', 'success'); ctx.render();
      }));

      container.querySelectorAll('[data-del-cat]').forEach(b => b.addEventListener('click', () => {
        const [type, idxStr] = b.dataset.delCat.split(':');
        const idx = Number(idxStr);
        const arr = type === 'income' ? state.custody.categories.income : state.custody.categories.expense;
        const name = arr[idx];
        if (!confirm(`هل تريد حذف البند «${name}»؟ ستبقى الحركات القديمة محفوظة.`)) return;
        arr.splice(idx, 1); ctx.save(); ctx.toast('تم حذف البند', 'info'); ctx.render();
      }));
    } else if (tab === 'people') {
      container.querySelector('#cus-add-person').addEventListener('click', () => openPersonModal(null));
      container.querySelectorAll('[data-edit-person]').forEach(b => b.addEventListener('click', () => {
        const c = state.custody.custodians.find(x => x.id === b.dataset.editPerson);
        if (c) openPersonModal(c);
      }));
      container.querySelectorAll('[data-del-person]').forEach(b => b.addEventListener('click', () => {
        if (state.custody.custodians.length <= 1) return ctx.toast('لا يمكن حذف آخر عهدة متبقية.', 'warning');
        const c = state.custody.custodians.find(x => x.id === b.dataset.delPerson);
        if (!confirm(`تحذير: سيتم حذف العهدة «${c?.name}» وجميع حركاتها. هل أنت متأكد؟`)) return;
        state.custody.custodians = state.custody.custodians.filter(x => x.id !== b.dataset.delPerson);
        state.custody.transactions = state.custody.transactions.filter(t => t.custodianId !== b.dataset.delPerson);
        if (state.custody.activeCustodianId === b.dataset.delPerson) state.custody.activeCustodianId = state.custody.custodians[0].id;
        ctx.save(); ctx.toast('تم حذف العهدة', 'info'); ctx.render();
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
              <div class="form-group"><label class="form-label">شكل تزيين اسم المندوب عند الطباعة</label>
                <select id="st-pstyle" class="form-control">
                  <option value="gold" ${c.printStyle === 'gold' ? 'selected' : ''}>إطار كلاسيكي مذهّب (الافتراضي)</option>
                  <option value="navy" ${c.printStyle === 'navy' ? 'selected' : ''}>رسمي كحلي وتيل</option>
                  <option value="mono" ${c.printStyle === 'mono' ? 'selected' : ''}>هادئ أبيض وأسود</option>
                </select>
              </div>
              <div class="form-group"><label class="form-label">حد اعتبار العميل/الشركة خاملة (يوم)</label><input type="number" id="st-inact" class="form-control num" value="${state.sales.inactiveDays || 60}" /></div>
              <div class="form-group span-2"><label class="form-label">رفع شعار الشركة للطباعة</label><input type="file" id="st-logo" accept="image/*" class="form-control" /></div>
            </div>
            <button type="button" class="btn btn-primary mt-12" id="st-save">حفظ الإعدادات</button>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><div class="card-title">النسخ الاحتياطي وتثبيت التطبيق</div><span class="badge badge-info">${kb} KB</span></div>
          <div class="card-body fs-sm">
            <div class="flex-center gap-12 mb-12" style="padding:10px;background:var(--bg-muted);border-radius:8px;border:1px solid var(--border);">
              <img src="icons/icon-192.png" alt="MA" style="width:46px;height:46px;border-radius:10px;" />
              <div>
                <div class="fw-700 text-navy">MA CRC Pro (تطبيق ويب PWA)</div>
                <div class="fs-xs text-muted">ثبّته على الهاتف أو اللابتوب ويعمل بأيقونتك الخاصة</div>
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
              <button type="button" class="btn btn-danger-soft btn-sm" id="st-wipe">مسح والبدء بملف فارغ</button>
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

    container.querySelector('#st-exp-json').addEventListener('click', () => {
      U().exportJSON(`crc-pro-backup-${U().todayISO()}.json`, state);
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
  }

  global.CrcOtherUI = { renderOverview, renderSuppliers, renderCustody, renderSettings, computeSuppliers, computeCustodySummary };
})(window);
