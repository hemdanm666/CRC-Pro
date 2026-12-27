/* ============================================================================
   CRC Pro - Overview, Suppliers, Custody V2 & Settings (CRC-Backup Compatible)
   ============================================================================ */

(function (global) {
  'use strict';

  const U = () => global.CrcUtils;
  const R = () => global.CrcRepEngine;
  const P = () => global.CrcPrint;

  // Exact supplier aggregation using minor units
  function computeSuppliers(state) {
    const map = new Map();
    (state.suppliers.operations || []).forEach(op => {
      const name = U().cleanDisplay(op.supplier) || 'غير محدد';
      const key = U().normalizeArabic(name);
      if (!map.has(key)) map.set(key, { name, ops: 0, debitM: 0, paidM: 0, lastDate: '' });
      const s = map.get(key);
      s.ops++;
      if (op.type === 'paid') s.paidM += U().toMinor(op.amount);
      else s.debitM += U().toMinor(op.amount);
      if (op.date && (!s.lastDate || op.date > s.lastDate)) s.lastDate = op.date;
    });
    return Array.from(map.values()).map(s => ({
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
    const supDebtM = sups.reduce((a, s) => a + U().toMinor(s.remaining), 0);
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
            <button type="button" class="btn btn-secondary btn-sm" data-goto="sales-reps">تقرير المناديب</button>
            <button type="button" class="btn btn-primary btn-sm" data-goto="sales-dash">لوحة المبيعات</button>
          </div>
        </div>
        <div class="card-body">
          <div class="kpi-grid" style="margin-bottom:0;">
            <div class="kpi-card accent-navy"><div class="kpi-label">صافي المبيعات</div><div class="kpi-value">${U().fmtMoney(sm.netSales, cur)}</div><div class="kpi-sub"><span>${sm.invoiceCount} فاتورة</span></div></div>
            <div class="kpi-card accent-emerald"><div class="kpi-label">إجمالي المحصل</div><div class="kpi-value text-success">${U().fmtMoney(sm.totalPaid, cur)}</div><div class="kpi-sub"><span>${U().fmtPct(sm.collectionRate)}</span></div></div>
            <div class="kpi-card accent-crimson"><div class="kpi-label">المتبقي على العملاء</div><div class="kpi-value text-danger">${U().fmtMoney(sm.totalRemaining, cur)}</div><div class="kpi-sub"><span>متأخر: ${U().fmtNum(sm.overdueAmount)}</span></div></div>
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
              <div class="kpi-card accent-crimson"><div class="kpi-label">المديونية المتبقية</div><div class="kpi-value text-danger">${U().fmtMoney(U().fromMinor(supDebtM), cur)}</div></div>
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

  // ---------- 2. SUPPLIERS ----------
  function renderSuppliers(container, ctx) {
    const state = ctx.getState();
    const cur = state.company.currency || 'ر.س';
    const sups = computeSuppliers(state);
    const ops = [...(state.suppliers.operations || [])].sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    container.innerHTML = `
      <div class="toolbar">
        <div class="toolbar-group"><span class="form-hint">إجمالي الموردين: <strong>${sups.length}</strong> • إجمالي الحركات: <strong>${ops.length}</strong></span></div>
        <div class="toolbar-group">
          <button type="button" class="btn btn-secondary btn-sm" id="sup-csv">تصدير CSV</button>
          <button type="button" class="btn btn-primary btn-sm" id="sup-print">طباعة التقرير</button>
          <button type="button" class="btn btn-navy btn-sm" id="sup-add">+ عملية مورد</button>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><div class="card-title">أرصدة الموردين</div></div>
        <div class="card-body p-0">
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>المورد</th><th class="num">الحركات</th><th class="num">إجمالي التعاملات</th><th class="num">المسدد</th><th class="num">المتبقي</th><th>آخر حركة</th></tr></thead>
              <tbody>
                ${sups.length === 0 ? '<tr><td colspan="6" class="empty-state">لا توجد بيانات موردين.</td></tr>' :
                  sups.map(s => `<tr>
                    <td class="fw-700">${U().esc(s.name)}</td><td class="num">${s.ops}</td>
                    <td class="num">${U().fmtNum(s.debit)}</td><td class="num text-success">${U().fmtNum(s.paid)}</td>
                    <td class="num fw-700 ${s.remaining > 0 ? 'text-danger' : 'text-success'}">${U().fmtMoney(s.remaining, cur)}</td>
                    <td class="num" style="text-align:right;">${U().esc(s.lastDate || '-')}</td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><div class="card-title">سجل عمليات الموردين</div></div>
        <div class="card-body p-0">
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>التاريخ</th><th>المورد</th><th>المرجع</th><th>النوع</th><th class="num">المبلغ</th><th>ملاحظات</th><th class="center">حذف</th></tr></thead>
              <tbody>
                ${ops.map(o => `<tr>
                  <td class="num" style="text-align:right;">${U().esc(o.date)}</td>
                  <td class="fw-600">${U().esc(o.supplier)}</td>
                  <td>${U().esc(o.ref || '-')}</td>
                  <td>${o.type === 'paid' ? '<span class="badge badge-success">سداد</span>' : '<span class="badge badge-danger">فاتورة / مشتريات</span>'}</td>
                  <td class="num fw-700">${U().fmtMoney(o.amount, cur)}</td>
                  <td>${U().esc(o.notes || '')}</td>
                  <td class="center"><button type="button" class="btn btn-ghost btn-xs" data-del-sp="${U().esc(o.id)}">✕</button></td>
                </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    container.querySelector('#sup-csv').addEventListener('click', () => {
      U().exportCSV(`suppliers-${U().todayISO()}.csv`, ['المورد', 'الحركات', 'إجمالي التعاملات', 'المسدد', 'المتبقي'], sups.map(s => [s.name, s.ops, s.debit, s.paid, s.remaining]));
      ctx.toast('تم تصدير تقرير الموردين', 'success');
    });
    container.querySelector('#sup-print').addEventListener('click', () => {
      const bodyHtml = `<table><thead><tr><th>المورد</th><th class="num">الحركات</th><th class="num">التعاملات</th><th class="num">المسدد</th><th class="num">المتبقي</th></tr></thead><tbody>${sups.map(s => `<tr><td>${U().esc(s.name)}</td><td class="num">${s.ops}</td><td class="num">${U().fmtNum(s.debit)}</td><td class="num">${U().fmtNum(s.paid)}</td><td class="num fw-700">${U().fmtNum(s.remaining)}</td></tr>`).join('')}</tbody></table>`;
      P().openPrintPreview({ state, reportTitle: 'تقرير أرصدة ومديونيات الموردين', periodLabel: 'كل الفترات', bodyHtml, openModalFn: ctx.openModal, closeModalFn: ctx.closeModal });
    });
    container.querySelector('#sup-add').addEventListener('click', () => {
      ctx.openModal({
        title: 'إضافة عملية مورد جديدة',
        bodyHtml: `<div class="form-grid">
          <div class="form-group"><label class="form-label">اسم المورد *</label><input type="text" id="sp-name" class="form-control" /></div>
          <div class="form-group"><label class="form-label">التاريخ</label><input type="date" id="sp-date" class="form-control" value="${U().todayISO()}" /></div>
          <div class="form-group"><label class="form-label">نوع العملية</label><select id="sp-type" class="form-control"><option value="debit">فاتورة مشتريات / مديونية</option><option value="paid">سداد دفعة للمورد</option></select></div>
          <div class="form-group"><label class="form-label">المبلغ *</label><input type="number" step="0.01" id="sp-amt" class="form-control num" /></div>
          <div class="form-group"><label class="form-label">المرجع</label><input type="text" id="sp-ref" class="form-control" /></div>
          <div class="form-group"><label class="form-label">ملاحظات</label><input type="text" id="sp-notes" class="form-control" /></div>
        </div>`,
        footerHtml: `<button type="button" class="btn btn-secondary" data-close-modal>إلغاء</button><button type="button" class="btn btn-primary" id="sp-save">حفظ</button>`,
        onMount: (modal) => modal.querySelector('#sp-save').addEventListener('click', () => {
          const supplier = U().cleanDisplay(modal.querySelector('#sp-name').value);
          const amount = U().round2(Number(modal.querySelector('#sp-amt').value) || 0);
          if (!supplier || amount <= 0) return ctx.toast('أدخل اسم المورد والمبلغ', 'error');
          state.suppliers.operations.push({ id: U().uid('sp'), supplier, date: modal.querySelector('#sp-date').value, type: modal.querySelector('#sp-type').value, amount, ref: modal.querySelector('#sp-ref').value.trim(), notes: modal.querySelector('#sp-notes').value.trim() });
          ctx.save(); ctx.closeModal(); ctx.toast('تمت إضافة العملية', 'success'); ctx.render();
        })
      });
    });
    container.querySelectorAll('[data-del-sp]').forEach(b => b.addEventListener('click', () => {
      state.suppliers.operations = state.suppliers.operations.filter(o => o.id !== b.dataset.delSp);
      ctx.save(); ctx.render();
    }));
  }

  // ---------- 3. CUSTODY V2 ----------
  function renderCustody(container, ctx) {
    const state = ctx.getState();
    const cur = state.company.currency || 'ر.س';
    const cus = computeCustodySummary(state);
    const activeId = state.custody.activeCustodianId || cus.byCust[0]?.id;
    const active = cus.byCust.find(c => c.id === activeId) || cus.byCust[0];
    const txs = (state.custody.transactions || []).filter(t => !active || t.custodianId === active.id).sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    container.innerHTML = `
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
        <div class="toolbar-group"><span class="fw-700 text-navy">حركات العهدة: ${U().esc(active?.name || '')}</span></div>
        <div class="toolbar-group">
          <button type="button" class="btn btn-secondary btn-sm" id="cus-add-person">+ عهدة جديدة</button>
          <button type="button" class="btn btn-secondary btn-sm" id="cus-print">طباعة كشف العهدة</button>
          <button type="button" class="btn btn-primary btn-sm" id="cus-add-tx">+ حركة عهدة</button>
        </div>
      </div>

      <div class="card">
        <div class="card-body p-0">
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>التاريخ</th><th>النوع</th><th>التصنيف</th><th>الجهة</th><th class="num">المبلغ</th><th>ملاحظات</th><th class="center">حذف</th></tr></thead>
              <tbody>
                ${txs.length === 0 ? '<tr><td colspan="7" class="empty-state">لا توجد حركات على هذه العهدة.</td></tr>' :
                  txs.map(t => `<tr>
                    <td class="num" style="text-align:right;">${U().esc(t.date)}</td>
                    <td>${t.type === 'income' ? '<span class="badge badge-success">إيراد / تغذية</span>' : '<span class="badge badge-danger">مصروف</span>'}</td>
                    <td class="fw-600">${U().esc(t.category || '-')}</td>
                    <td>${U().esc(t.party || '-')}</td>
                    <td class="num fw-700 ${t.type === 'income' ? 'text-success' : 'text-danger'}">${U().fmtMoney(t.amount, cur)}</td>
                    <td>${U().esc(t.notes || '')}</td>
                    <td class="center"><button type="button" class="btn btn-ghost btn-xs" data-del-tx="${U().esc(t.id)}">✕</button></td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-pick-cust]').forEach(el => el.addEventListener('click', () => { state.custody.activeCustodianId = el.dataset.pickCust; ctx.save(); ctx.render(); }));
    container.querySelector('#cus-add-person').addEventListener('click', () => {
      ctx.openModal({
        title: 'إنشاء عهدة / أمين عهدة جديد',
        size: 'modal-sm',
        bodyHtml: `<div class="form-group mb-12"><label class="form-label">الاسم *</label><input type="text" id="cp-name" class="form-control" /></div><div class="form-group"><label class="form-label">الرصيد الافتتاحي</label><input type="number" step="0.01" id="cp-open" class="form-control num" value="0" /></div>`,
        footerHtml: `<button type="button" class="btn btn-secondary" data-close-modal>إلغاء</button><button type="button" class="btn btn-primary" id="cp-save">إنشاء</button>`,
        onMount: (modal) => modal.querySelector('#cp-save').addEventListener('click', () => {
          const name = U().cleanDisplay(modal.querySelector('#cp-name').value);
          if (!name) return;
          const id = U().uid('cust');
          state.custody.custodians.push({ id, name, openingBalance: U().round2(Number(modal.querySelector('#cp-open').value) || 0), openingDate: U().todayISO() });
          state.custody.activeCustodianId = id;
          ctx.save(); ctx.closeModal(); ctx.toast('تمت إضافة العهدة بنجاح', 'success'); ctx.render();
        })
      });
    });
    container.querySelector('#cus-add-tx').addEventListener('click', () => {
      const cats = [...(state.custody.categories.expense || []), ...(state.custody.categories.income || [])];
      ctx.openModal({
        title: `إضافة حركة على ${active?.name || 'العهدة'}`,
        bodyHtml: `<div class="form-grid">
          <div class="form-group"><label class="form-label">النوع</label><select id="tx-type" class="form-control"><option value="expense">مصروف</option><option value="income">إيراد / تغذية</option></select></div>
          <div class="form-group"><label class="form-label">التاريخ</label><input type="date" id="tx-date" class="form-control" value="${U().todayISO()}" /></div>
          <div class="form-group"><label class="form-label">التصنيف</label><input type="text" id="tx-cat" list="tx-cats-dl" class="form-control" /><datalist id="tx-cats-dl">${cats.map(c => `<option value="${U().esc(c)}">`).join('')}</datalist></div>
          <div class="form-group"><label class="form-label">المبلغ *</label><input type="number" step="0.01" id="tx-amt" class="form-control num" /></div>
          <div class="form-group"><label class="form-label">الجهة / المستفيد</label><input type="text" id="tx-party" class="form-control" /></div>
          <div class="form-group"><label class="form-label">ملاحظات</label><input type="text" id="tx-notes" class="form-control" /></div>
        </div>`,
        footerHtml: `<button type="button" class="btn btn-secondary" data-close-modal>إلغاء</button><button type="button" class="btn btn-primary" id="tx-save">حفظ الحركة</button>`,
        onMount: (modal) => modal.querySelector('#tx-save').addEventListener('click', () => {
          const amount = U().round2(Number(modal.querySelector('#tx-amt').value) || 0);
          if (amount <= 0) return ctx.toast('أدخل مبلغًا صحيحًا', 'error');
          state.custody.transactions.push({ id: U().uid('tx'), custodianId: active.id, date: modal.querySelector('#tx-date').value, type: modal.querySelector('#tx-type').value, category: modal.querySelector('#tx-cat').value.trim(), party: modal.querySelector('#tx-party').value.trim(), amount, notes: modal.querySelector('#tx-notes').value.trim() });
          ctx.save(); ctx.closeModal(); ctx.toast('تمت إضافة الحركة', 'success'); ctx.render();
        })
      });
    });
    container.querySelector('#cus-print').addEventListener('click', () => {
      const bodyHtml = `<table><thead><tr><th>التاريخ</th><th>النوع</th><th>التصنيف</th><th>الجهة</th><th class="num">المبلغ</th><th>ملاحظات</th></tr></thead><tbody>${txs.map(t => `<tr><td class="num" style="text-align:right;">${U().esc(t.date)}</td><td>${t.type === 'income' ? 'تغذية' : 'مصروف'}</td><td>${U().esc(t.category || '-')}</td><td>${U().esc(t.party || '-')}</td><td class="num">${U().fmtNum(t.amount)}</td><td>${U().esc(t.notes || '')}</td></tr>`).join('')}</tbody></table>`;
      P().openPrintPreview({
        state, reportTitle: `كشف العهدة: ${active?.name || ''}`, periodLabel: 'كل الفترات',
        kpis: [{ label: 'الافتتاحي', value: U().fmtMoney(active?.openingBalance || 0, cur) }, { label: 'الإيرادات', value: U().fmtMoney(active?.income || 0, cur) }, { label: 'المصروفات', value: U().fmtMoney(active?.expense || 0, cur) }, { label: 'الرصيد المتاح', value: U().fmtMoney(active?.balance || 0, cur) }],
        bodyHtml, openModalFn: ctx.openModal, closeModalFn: ctx.closeModal
      });
    });
    container.querySelectorAll('[data-del-tx]').forEach(b => b.addEventListener('click', () => {
      state.custody.transactions = state.custody.transactions.filter(t => t.id !== b.dataset.delTx);
      ctx.save(); ctx.render();
    }));
  }

  // ---------- 4. SETTINGS & BACKUP (100% Compatible with Original CRC!) ----------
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
              <div class="form-group"><label class="form-label">حد اعتبار العميل خاملًا (يوم)</label><input type="number" id="st-inact" class="form-control num" value="${state.sales.inactiveDays || 60}" /></div>
              <div class="form-group span-2"><label class="form-label">رفع شعار الشركة للطباعة</label><input type="file" id="st-logo" accept="image/*" class="form-control" /></div>
            </div>
            <button type="button" class="btn btn-primary mt-12" id="st-save">حفظ الإعدادات</button>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><div class="card-title">النسخ الاحتياطي واستيراد بيانات CRC</div><span class="badge badge-info">${kb} KB</span></div>
          <div class="card-body fs-sm">
            <p class="mb-12 text-secondary">هذا الإصدار متوافق تمامًا مع ملفات النسخ الاحتياطي <strong>JSON</strong> الصادرة من نظام <strong>CRC الأصلي</strong> — يمكنك استيراد بياناتك القديمة مباشرة مع الحفاظ الكامل عليها.</p>
            <div class="flex flex-wrap gap-8 mb-16">
              <button type="button" class="btn btn-primary btn-sm" id="st-exp-json">تحميل نسخة احتياطية JSON</button>
              <label class="btn btn-navy btn-sm" style="cursor:pointer;">استيراد JSON (يدعم CRC الأصلي)<input type="file" id="st-imp-json" accept=".json" style="display:none;" /></label>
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
          const upgraded = global.CrcState.normalizeState(parsed);
          ctx.setState(upgraded);
          ctx.save();
          ctx.toast('تم استيراد وترقية البيانات بنجاح! يمكنك الآن فتح مركز دمج الأسماء.', 'success');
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
      if (!confirm('تحذير: سيتم مسح جميع البيانات الحالية. يُنصح بتحميل نسخة احتياطية أولًا. متابعة؟')) return;
      ctx.setState(global.CrcState.createDefaultState());
      ctx.save(); ctx.toast('تم تصفير البيانات والبدء من الصفر', 'info'); ctx.navigate('sales-import');
    });
  }

  global.CrcOtherUI = { renderOverview, renderSuppliers, renderCustody, renderSettings, computeSuppliers, computeCustodySummary };
})(window);
