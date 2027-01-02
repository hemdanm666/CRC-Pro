/* ============================================================================
   CRC Pro - Executive Print & PDF Engine
   Renders the GRAND CENTERED DECORATED SALES REPRESENTATIVE NAME BANNER
   automatically at the top of printed / PDF pages whenever a rep is selected!
   Supports 3 ornamental styles (Royal Gold, Executive Navy, Minimal Mono)
   and Portrait / Landscape orientation with live preview before printing.
   ============================================================================ */

(function (global) {
  'use strict';

  const U = () => global.CrcUtils;

  const CORNER_SVG = `<svg class="rep-hero-corner" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
    <path d="M22 2v12c0 4-3 8-8 8H2"/>
    <path d="M22 6c-3 0-6 3-6 6"/>
    <circle cx="19" cy="5" r="1.4" fill="currentColor" stroke="none"/>
  </svg>`;

  function buildCompanyBarHTML(company, reportTitle, periodLabel, extraMeta = '') {
    const c = company || {};
    const metaParts = [];
    if (c.activity) metaParts.push(U().esc(c.activity));
    if (c.vatNo) metaParts.push(`الرقم الضريبي: ${U().esc(c.vatNo)}`);
    if (c.crNo) metaParts.push(`السجل التجاري: ${U().esc(c.crNo)}`);
    if (c.phone) metaParts.push(`هاتف: ${U().esc(c.phone)}`);
    if (c.address) metaParts.push(U().esc(c.address));

    return `
      <div class="exec-company-bar">
        <div class="exec-company-brand">
          ${c.logo ? `<img class="exec-company-logo" src="${U().esc(c.logo)}" alt="شعار الشركة" />` : ''}
          <div>
            <div class="exec-company-name">${U().esc(c.name || 'النظام المالي المتكامل المطور (CRC Pro)')}</div>
            <div class="exec-company-meta">${metaParts.join(' • ')}</div>
          </div>
        </div>
        <div class="exec-report-meta">
          <strong>${U().esc(reportTitle)}</strong>
          <div class="exec-print-date-box">تاريخ الطباعة: ${U().todayISO()}</div>
          <div class="exec-period-line">الفترة: ${U().esc(periodLabel || 'كل الفترات')}</div>
          ${extraMeta ? `<div>${extraMeta}</div>` : ''}
        </div>
      </div>
    `;
  }

  // Build the signature centered, large, decorated Hero Banner (Sales Rep / Supplier / Custodian)
  function buildRepHeroBannerHTML({ selectedReps, reportTitle, periodLabel, style = 'gold', eyebrowLabel = '' }) {
    const list = (selectedReps || []).filter(Boolean);
    if (!list.length) return '';

    const isSingle = list.length === 1;
    const eyebrow = eyebrowLabel || (isSingle ? 'مسؤول المبيعات' : `مسؤولو المبيعات (${list.length})`);
    const displayName = isSingle ? list[0] : list.join('  •  ');
    const allowed = ['gold', 'navy', 'emerald', 'burgundy', 'slate', 'mono'];
    const styleCls = allowed.includes(style) ? `style-${style}` : 'style-gold';

    return `
      <div class="rep-hero-banner ${styleCls}">
        <span class="rep-hero-corner tl">${CORNER_SVG.replace('class="rep-hero-corner"', 'width="26" height="26"')}</span>
        <span class="rep-hero-corner tr">${CORNER_SVG.replace('class="rep-hero-corner"', 'width="26" height="26"')}</span>
        <span class="rep-hero-corner bl">${CORNER_SVG.replace('class="rep-hero-corner"', 'width="26" height="26"')}</span>
        <span class="rep-hero-corner br">${CORNER_SVG.replace('class="rep-hero-corner"', 'width="26" height="26"')}</span>

        <div class="rep-hero-eyebrow">✦ ${U().esc(eyebrow)} ✦</div>
        <div class="rep-hero-name ${isSingle ? '' : 'multi'}">${U().esc(displayName)}</div>

        <div class="rep-hero-divider">
          <span class="rep-hero-rule"></span>
          <span class="rep-hero-diamond">❖</span>
          <span class="rep-hero-rule"></span>
        </div>

        <div class="rep-hero-sub">
          <span class="rep-hero-pill">${U().esc(reportTitle)}</span>
          <span class="rep-hero-pill">الفترة: ${U().esc(periodLabel || 'كل الفترات')}</span>
          <span class="rep-hero-pill rep-hero-date-pill">تاريخ الطباعة: ${U().todayISO()}</span>
        </div>
      </div>
    `;
  }

  function buildExecutiveDocument({ company, reportTitle, periodLabel, selectedReps = [], eyebrowLabel = '', kpis = [], bodyHtml = '', printStyle = null }) {
    const style = printStyle || company?.printStyle || 'gold';
    const kpiHtml = kpis.length
      ? `<div class="exec-kpi-row">${kpis.map(k => `<div class="exec-kpi-box"><small>${U().esc(k.label)}</small><strong style="${k.color ? `color:${k.color};` : ''}">${U().esc(k.value)}</strong></div>`).join('')}</div>`
      : '';

    return `
      <div class="exec-print-sheet">
        ${buildCompanyBarHTML(company, reportTitle, periodLabel)}
        ${buildRepHeroBannerHTML({ selectedReps, reportTitle, periodLabel, style, eyebrowLabel })}
        ${kpiHtml}
        ${bodyHtml}
        <div class="exec-footer-note">
          <span>${U().esc(company?.footerNote || 'تقرير رسمي صادر عن نظام MA PRO')}</span>
          <span>طُبع بتاريخ ${U().todayISO()} — جميع الأرقام محسوبة بدقة القروش/الهلالات الصحيحة</span>
        </div>
      </div>
    `;
  }

  function executePrint(html, orientation = 'portrait') {
    const styleEl = document.getElementById('dynamicPrintPageStyle');
    if (styleEl) {
      styleEl.textContent = `@page { size: A4 ${orientation === 'landscape' ? 'landscape' : 'portrait'}; margin: 10mm; }`;
    }
    const root = document.getElementById('print-root');
    if (!root) return;
    root.innerHTML = html;
    setTimeout(() => { window.print(); }, 90);
  }

  // Interactive Print Preview & Style/Orientation Picker Modal
  function openPrintPreview({ state, reportTitle, periodLabel, selectedReps = [], eyebrowLabel = '', kpis = [], bodyHtml = '', defaultOrientation = 'portrait', onStyleChange = null, openModalFn, closeModalFn }) {
    let curStyle = state.company?.printStyle || 'gold';
    let curOrient = defaultOrientation;
    const hasRep = selectedReps && selectedReps.length > 0;

    const getDoc = () => buildExecutiveDocument({
      company: state.company,
      reportTitle,
      periodLabel,
      selectedReps,
      eyebrowLabel,
      kpis,
      bodyHtml,
      printStyle: curStyle
    });

    openModalFn({
      title: hasRep
        ? `معاينة الطباعة وحفظ PDF — ${selectedReps.length === 1 ? selectedReps[0] : `${selectedReps.length} أسماء محددة`}`
        : `معاينة الطباعة وحفظ PDF — ${reportTitle}`,
      size: 'modal-xl',
      bodyHtml: `
        <div class="toolbar mb-12" style="background:var(--bg-muted);padding:10px 12px;border-radius:8px;border:1px solid var(--border);">
          <div class="toolbar-group">
            <span class="sf-label">اتجاه الورق:</span>
            <select id="pp-orient" class="form-control input-sm" style="width:145px;">
              <option value="portrait" ${curOrient === 'portrait' ? 'selected' : ''}>عمودي (Portrait)</option>
              <option value="landscape" ${curOrient === 'landscape' ? 'selected' : ''}>أفقي (Landscape)</option>
            </select>
            ${hasRep ? `
              <span class="sf-label" style="margin-right:8px;">شكل تزيين الاسم:</span>
              <select id="pp-style" class="form-control input-sm" style="width:220px;">
                <option value="gold" ${curStyle === 'gold' ? 'selected' : ''}>1. إطار كلاسيكي مذهّب (ملكي)</option>
                <option value="navy" ${curStyle === 'navy' ? 'selected' : ''}>2. رسمي كحلي وتيل (تنفيذي)</option>
                <option value="emerald" ${curStyle === 'emerald' ? 'selected' : ''}>3. زمردي فاخر بحدود ذهبية</option>
                <option value="burgundy" ${curStyle === 'burgundy' ? 'selected' : ''}>4. عنابي كلاسيكي (شهادة رسمية)</option>
                <option value="slate" ${curStyle === 'slate' ? 'selected' : ''}>5. أردوازي عصري بخطوط هندسية</option>
                <option value="mono" ${curStyle === 'mono' ? 'selected' : ''}>6. أبيض وأسود (اقتصادي للطابعة)</option>
              </select>
            ` : '<span class="badge badge-info">تلميح: حدّد اسمًا من الفلتر ليظهر اسمه كبيرًا ومزيّنًا في أعلى الصفحة!</span>'}
          </div>
          <div class="toolbar-group">
            <span class="fs-xs text-muted">اختر "حفظ كـ PDF" من نافذة الطباعة لحفظ الملف.</span>
          </div>
        </div>
        <div class="print-preview-frame" id="pp-preview">${getDoc()}</div>
      `,
      footerHtml: `
        <button type="button" class="btn btn-secondary" data-close-modal>إغلاق</button>
        <button type="button" class="btn btn-primary" id="pp-btn-print">طباعة / حفظ PDF الآن</button>
      `,
      onMount: (modal) => {
        const refresh = () => { modal.querySelector('#pp-preview').innerHTML = getDoc(); };
        const oSel = modal.querySelector('#pp-orient');
        const sSel = modal.querySelector('#pp-style');
        if (oSel) oSel.addEventListener('change', () => { curOrient = oSel.value; });
        if (sSel) sSel.addEventListener('change', () => {
          curStyle = sSel.value;
          if (state.company) state.company.printStyle = curStyle;
          if (onStyleChange) onStyleChange(curStyle);
          refresh();
        });
        modal.querySelector('#pp-btn-print').addEventListener('click', () => {
          const finalHtml = getDoc();
          closeModalFn();
          executePrint(finalHtml, curOrient);
        });
      }
    });
  }

  global.CrcPrint = {
    buildCompanyBarHTML,
    buildRepHeroBannerHTML,
    buildExecutiveDocument,
    executePrint,
    openPrintPreview
  };
})(window);
