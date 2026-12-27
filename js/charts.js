/* ============================================================================
   CRC Pro - Crisp Pure-SVG Charts (Zero External CDN Dependency)
   ============================================================================ */

(function (global) {
  'use strict';

  function compact(v) {
    const a = Math.abs(v);
    if (a >= 1_000_000) return (v / 1_000_000).toFixed(1) + 'M';
    if (a >= 1_000) return (v / 1_000).toFixed(1) + 'K';
    return String(Math.round(v));
  }

  function renderMonthlyChart(trend) {
    if (!trend || !trend.length) return '<div class="empty-state">لا توجد بيانات شهرية لعرضها.</div>';
    const maxV = Math.max(100, ...trend.flatMap(t => [t.sales, t.paid, t.quotes]));
    const W = 640, H = 225, padL = 48, padR = 16, padT = 18, padB = 36;
    const cw = W - padL - padR, ch = H - padT - padB;
    const gw = cw / trend.length;
    const bw = Math.min(20, gw * 0.25);

    let grid = '';
    for (let i = 0; i <= 4; i++) {
      const y = padT + (ch * i) / 4;
      grid += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#E2E8F0" stroke-dasharray="${i === 4 ? '0' : '3,3'}"/>`;
      grid += `<text x="${padL - 7}" y="${y + 4}" text-anchor="end" font-size="10.5" fill="#6C7F91">${compact(maxV * (1 - i / 4))}</text>`;
    }

    let bars = '';
    trend.forEach((d, idx) => {
      const cx = padL + idx * gw + gw / 2;
      const sh = Math.max(0, (d.sales / maxV) * ch);
      const ph = Math.max(0, (d.paid / maxV) * ch);
      const qh = Math.max(0, (d.quotes / maxV) * ch);
      bars += `<g>
        <rect x="${cx - bw * 1.5 - 2}" y="${padT + ch - sh}" width="${bw}" height="${sh}" rx="3" fill="#0B253C"><title>${d.ym} مبيعات: ${global.CrcUtils.fmtNum(d.sales)}</title></rect>
        <rect x="${cx - bw * 0.5}" y="${padT + ch - ph}" width="${bw}" height="${ph}" rx="3" fill="#0C7C74"><title>${d.ym} محصل: ${global.CrcUtils.fmtNum(d.paid)}</title></rect>
        <rect x="${cx + bw * 0.5 + 2}" y="${padT + ch - qh}" width="${bw}" height="${qh}" rx="3" fill="#D4AE5F"><title>${d.ym} عروض: ${global.CrcUtils.fmtNum(d.quotes)}</title></rect>
        <text x="${cx}" y="${H - 12}" text-anchor="middle" font-size="10.5" fill="#425568">${d.ym.slice(2)}</text>
      </g>`;
    });

    return `
      <svg viewBox="0 0 ${W} ${H}" width="100%" style="max-height:235px;display:block;">${grid}${bars}</svg>
      <div style="display:flex;justify-content:center;gap:14px;font-size:0.78rem;color:#425568;margin-top:6px;flex-wrap:wrap;">
        <span><i style="display:inline-block;width:10px;height:10px;background:#0B253C;border-radius:2px;margin-left:5px;"></i>المبيعات</span>
        <span><i style="display:inline-block;width:10px;height:10px;background:#0C7C74;border-radius:2px;margin-left:5px;"></i>المحصل</span>
        <span><i style="display:inline-block;width:10px;height:10px;background:#D4AE5F;border-radius:2px;margin-left:5px;"></i>قيمة العروض</span>
      </div>`;
  }

  function renderDonut(items, centerLabel = 'الإجمالي') {
    const valid = (items || []).filter(i => i.value > 0);
    if (!valid.length) return '<div class="empty-state" style="padding:20px;">لا توجد بيانات.</div>';
    const total = valid.reduce((s, x) => s + x.value, 0);
    const rawPcts = valid.map(x => (x.value / total) * 100);
    const intPcts = rawPcts.map(p => Math.floor(p));
    let rem = 100 - intPcts.reduce((a, b) => a + b, 0);
    rawPcts.map((p, i) => ({ i, f: p - Math.floor(p) })).sort((a, b) => b.f - a.f).forEach((o, k) => { if (k < rem) intPcts[o.i]++; });

    const R = 58, CX = 78, CY = 78, C = 2 * Math.PI * R;
    let off = 0, arcs = '', legend = '';
    valid.forEach((it, idx) => {
      const dash = (it.value / total) * C;
      arcs += `<circle cx="${CX}" cy="${CY}" r="${R}" fill="none" stroke="${it.color}" stroke-width="22" stroke-dasharray="${dash} ${C - dash}" stroke-dashoffset="${-off}" transform="rotate(-90 ${CX} ${CY})"><title>${it.label}: ${global.CrcUtils.fmtNum(it.value)}</title></circle>`;
      off += dash;
      legend += `<div class="flex-between fs-sm" style="padding:3px 0;gap:8px;">
        <span class="flex-center"><span style="width:10px;height:10px;border-radius:3px;background:${it.color};display:inline-block;"></span><span>${global.CrcUtils.esc(it.label)}</span></span>
        <span class="num fw-700">${intPcts[idx]}%</span>
      </div>`;
    });

    return `<div style="display:flex;align-items:center;justify-content:center;gap:16px;flex-wrap:wrap;">
      <svg viewBox="0 0 156 156" width="148" height="148" style="flex-shrink:0;">${arcs}
        <text x="${CX}" y="${CY - 4}" text-anchor="middle" font-size="10.5" fill="#6C7F91">${global.CrcUtils.esc(centerLabel)}</text>
        <text x="${CX}" y="${CY + 14}" text-anchor="middle" font-size="13.5" font-weight="700" fill="#0B253C">${compact(total)}</text>
      </svg>
      <div style="flex:1;min-width:155px;">${legend}</div>
    </div>`;
  }

  function renderRepBars(reps, currency = 'ر.س') {
    const top = (reps || []).slice(0, 7);
    if (!top.length) return '<div class="empty-state">لا توجد بيانات مناديب.</div>';
    const maxV = Math.max(1, ...top.map(r => Math.max(r.netSales, 0)));
    return top.map(r => {
      const salesPct = Math.round((Math.max(0, r.netSales) / maxV) * 100);
      const paidPct = Math.round((Math.max(0, r.totalPaid) / maxV) * 100);
      return `<div style="margin-bottom:11px;">
        <div class="flex-between fs-sm" style="margin-bottom:3px;">
          <span class="fw-700 text-navy">${global.CrcUtils.esc(r.name)}</span>
          <span class="num fs-xs"><strong>${global.CrcUtils.fmtMoney(r.netSales, currency)}</strong> • تحصيل ${r.collectionRate}%</span>
        </div>
        <div style="display:flex;flex-direction:column;gap:3px;">
          <div class="progress-bar"><div class="progress-fill" style="width:${salesPct}%;background:#0B253C;"></div></div>
          <div class="progress-bar"><div class="progress-fill" style="width:${paidPct}%;background:#0C7C74;"></div></div>
        </div>
      </div>`;
    }).join('');
  }

  global.CrcCharts = { renderMonthlyChart, renderDonut, renderRepBars };
})(window);
