/* ============================================================================
   CRC Pro - Smart Sales Rep Merge Engine, Persistent Aliases, Undo History,
   Data Quality Auditor & High-Precision Sales/Quote Analytics
   ============================================================================ */

(function (global) {
  'use strict';

  const U = () => global.CrcUtils;

  function ensureSalesExtras(sales) {
    if (!sales.repAliases || typeof sales.repAliases !== 'object') sales.repAliases = {};
    if (!sales.clientAliases || typeof sales.clientAliases !== 'object') sales.clientAliases = {};
    if (!Array.isArray(sales.mergeHistory)) sales.mergeHistory = [];
    if (!sales.inactiveDays) sales.inactiveDays = 60;
    if (!Array.isArray(sales.invoices)) sales.invoices = [];
    if (!Array.isArray(sales.quotations)) sales.quotations = [];
    return sales;
  }

  // Resolve any raw rep name through persistent Alias Rules -> cleaned display name
  function resolveRepName(sales, raw) {
    ensureSalesExtras(sales);
    const cleaned = U().cleanDisplay(raw);
    if (!cleaned) return 'غير محدد';
    const key = U().repExactKey(cleaned);
    if (sales.repAliases[key]) return sales.repAliases[key];
    // Also check stripped fuzzy prefix alias if explicitly registered
    const fk = U().repFuzzyKey(cleaned);
    if (fk && sales.repAliases[fk]) return sales.repAliases[fk];
    return cleaned;
  }

  function resolveClientName(sales, raw) {
    ensureSalesExtras(sales);
    const cleaned = U().cleanDisplay(raw);
    if (!cleaned) return 'غير محدد';
    const key = U().normalizeArabic(cleaned);
    if (sales.clientAliases[key]) return sales.clientAliases[key];
    return cleaned;
  }

  // Raw distinct display variants (preserving exact spelling differences so user sees duplicates!)
  function getRawRepVariants(sales) {
    ensureSalesExtras(sales);
    const map = new Map();
    const touch = (raw, field, amount = 0) => {
      const display = U().cleanDisplay(raw) || 'غير محدد';
      if (!map.has(display)) {
        map.set(display, {
          name: display,
          exactKey: U().repExactKey(display),
          fuzzyKey: U().repFuzzyKey(display),
          invCount: 0,
          quoteCount: 0,
          salesMinor: 0
        });
      }
      const entry = map.get(display);
      entry[field]++;
      entry.salesMinor += U().toMinor(amount);
    };
    sales.invoices.forEach(i => touch(i.rep, 'invCount', i.total));
    sales.quotations.forEach(q => touch(q.rep, 'quoteCount', 0));
    return Array.from(map.values()).map(r => ({
      ...r,
      totalSales: U().fromMinor(r.salesMinor)
    })).sort((a, b) => (b.invCount + b.quoteCount) - (a.invCount + a.quoteCount) || a.name.localeCompare(b.name, 'ar'));
  }

  // Smart Combined Reps for filters & reports (grouped by deep-normalized exact key)
  function getCombinedReps(sales) {
    ensureSalesExtras(sales);
    const map = new Map();
    const touch = (raw, field, amount = 0) => {
      const display = U().cleanDisplay(raw) || 'غير محدد';
      const key = U().repExactKey(display);
      if (!map.has(key)) {
        map.set(key, { key, name: display, variants: new Set(), invCount: 0, quoteCount: 0, salesMinor: 0, bestCount: 0 });
      }
      const r = map.get(key);
      r.variants.add(display);
      r[field]++;
      r.salesMinor += U().toMinor(amount);
      // Prefer alias target or the most frequent spelling
      if (sales.repAliases[key]) {
        r.name = sales.repAliases[key];
      } else {
        const count = r.invCount + r.quoteCount;
        if (count > r.bestCount && display.length >= 2) { r.name = display; r.bestCount = count; }
      }
    };
    sales.invoices.forEach(i => touch(i.rep, 'invCount', i.total));
    sales.quotations.forEach(q => touch(q.rep, 'quoteCount', 0));
    return Array.from(map.values())
      .map(r => ({
        key: r.key,
        name: r.name,
        variantCount: r.variants.size,
        variants: Array.from(r.variants),
        invCount: r.invCount,
        quoteCount: r.quoteCount,
        totalSales: U().fromMinor(r.salesMinor)
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  }

  // Automatic Duplicate & Similar Name Cluster Detector
  function detectDuplicateClusters(sales, fuzzyThreshold = 0.76) {
    const variants = getRawRepVariants(sales).filter(v => v.name !== 'غير محدد');
    const exactGroups = new Map();

    // 1. Exact Arabic/English normalized groups (100% confident)
    variants.forEach(v => {
      if (!exactGroups.has(v.exactKey)) exactGroups.set(v.exactKey, []);
      exactGroups.get(v.exactKey).push(v);
    });

    const exactClusters = [];
    const exactRepReps = [];
    exactGroups.forEach((members, key) => {
      const sorted = [...members].sort((a, b) => (b.invCount + b.quoteCount) - (a.invCount + a.quoteCount));
      const suggestedTarget = sales.repAliases[key] || sorted[0].name;
      if (members.length > 1) {
        exactClusters.push({
          id: `ex_${key}`,
          kind: 'exact',
          similarity: 100,
          suggestedTarget,
          members: sorted,
          totalRecords: sorted.reduce((s, m) => s + m.invCount + m.quoteCount, 0)
        });
      }
      exactRepReps.push({
        key,
        display: suggestedTarget,
        members: sorted
      });
    });

    // 2. Fuzzy groups across distinct normalized keys using Union-Find
    const n = exactRepReps.length;
    const parent = Array.from({ length: n }, (_, i) => i);
    const find = x => (parent[x] === x ? x : (parent[x] = find(parent[x])));
    const union = (a, b) => { parent[find(a)] = find(b); };
    const pairScores = new Map();

    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const sc = U().similarityScore(exactRepReps[i].display, exactRepReps[j].display);
        if (sc >= fuzzyThreshold) {
          union(i, j);
          const pk = `${Math.min(find(i), find(j))}`;
          pairScores.set(`${i}_${j}`, sc);
        }
      }
    }

    const fuzzyBuckets = new Map();
    for (let i = 0; i < n; i++) {
      const root = find(i);
      if (!fuzzyBuckets.has(root)) fuzzyBuckets.set(root, []);
      fuzzyBuckets.get(root).push({ idx: i, rep: exactRepReps[i] });
    }

    const fuzzyClusters = [];
    fuzzyBuckets.forEach(bucket => {
      if (bucket.length < 2) return;
      const allMembers = bucket.flatMap(b => b.rep.members).sort((a, b) => (b.invCount + b.quoteCount) - (a.invCount + a.quoteCount));
      // Best similarity inside cluster
      let maxSc = 0;
      for (let a = 0; a < bucket.length; a++) {
        for (let b = a + 1; b < bucket.length; b++) {
          const sc = U().similarityScore(bucket[a].rep.display, bucket[b].rep.display);
          if (sc > maxSc) maxSc = sc;
        }
      }
      fuzzyClusters.push({
        id: `fz_${bucket.map(b => b.rep.key).join('|').slice(0, 40)}`,
        kind: 'fuzzy',
        similarity: Math.round(maxSc * 100),
        suggestedTarget: allMembers[0].name,
        members: allMembers,
        totalRecords: allMembers.reduce((s, m) => s + m.invCount + m.quoteCount, 0)
      });
    });

    fuzzyClusters.sort((a, b) => b.similarity - a.similarity || b.totalRecords - a.totalRecords);
    exactClusters.sort((a, b) => b.totalRecords - a.totalRecords);

    return {
      exactClusters,
      fuzzyClusters,
      totalSuggestions: exactClusters.length + fuzzyClusters.length
    };
  }

  // Merge selected rep names into targetName, save persistent aliases & undo snapshot
  function mergeReps(sales, sourceNames, rawTargetName, { saveAlias = true, reason = 'manual' } = {}) {
    ensureSalesExtras(sales);
    const targetName = U().cleanDisplay(rawTargetName);
    if (!targetName) throw new Error('يرجى إدخال الاسم الموحد الجديد.');
    if (!Array.isArray(sourceNames) || sourceNames.length < 1) {
      throw new Error('اختر اسمًا واحدًا على الأقل للدمج أو التوحيد.');
    }

    const srcExactSet = new Set(sourceNames.map(n => U().cleanDisplay(n) || 'غير محدد'));
    const srcNormSet = new Set(sourceNames.map(n => U().repExactKey(n)));

    const invUndo = [];
    const qtUndo = [];
    let invUpdated = 0;
    let qtUpdated = 0;

    sales.invoices.forEach(inv => {
      const disp = U().cleanDisplay(inv.rep) || 'غير محدد';
      const nk = U().repExactKey(disp);
      if ((srcExactSet.has(disp) || srcNormSet.has(nk)) && inv.rep !== targetName) {
        invUndo.push({ id: inv.id, prevRep: inv.rep });
        inv.rep = targetName;
        invUpdated++;
      }
    });

    sales.quotations.forEach(qt => {
      const disp = U().cleanDisplay(qt.rep) || 'غير محدد';
      const nk = U().repExactKey(disp);
      if ((srcExactSet.has(disp) || srcNormSet.has(nk)) && qt.rep !== targetName) {
        qtUndo.push({ id: qt.id, prevRep: qt.rep });
        qt.rep = targetName;
        qtUpdated++;
      }
    });

    const addedAliasKeys = [];
    if (saveAlias) {
      sourceNames.forEach(n => {
        const k = U().repExactKey(n);
        if (k && k !== U().repExactKey('غير محدد')) {
          sales.repAliases[k] = targetName;
          addedAliasKeys.push(k);
        }
      });
      // Ensure target's own normalized key resolves to targetName (clean canonical casing/hamza!)
      const tk = U().repExactKey(targetName);
      if (tk && tk !== U().repExactKey('غير محدد')) {
        sales.repAliases[tk] = targetName;
        if (!addedAliasKeys.includes(tk)) addedAliasKeys.push(tk);
      }
    }

    const log = {
      id: U().uid('mrg'),
      timestamp: new Date().toISOString(),
      reason,
      sources: Array.from(new Set(sourceNames.map(n => U().cleanDisplay(n) || 'غير محدد'))),
      targetName,
      invUpdated,
      qtUpdated,
      invUndo,
      qtUndo,
      addedAliasKeys
    };
    sales.mergeHistory.unshift(log);
    if (sales.mergeHistory.length > 40) sales.mergeHistory = sales.mergeHistory.slice(0, 40);

    return log;
  }

  function undoMerge(sales, mergeId) {
    ensureSalesExtras(sales);
    const idx = sales.mergeHistory.findIndex(m => m.id === mergeId);
    if (idx === -1) throw new Error('سجل الدمج غير موجود.');
    const log = sales.mergeHistory[idx];

    const invMap = new Map(sales.invoices.map(i => [i.id, i]));
    (log.invUndo || []).forEach(u => { if (invMap.has(u.id)) invMap.get(u.id).rep = u.prevRep; });

    const qtMap = new Map(sales.quotations.map(q => [q.id, q]));
    (log.qtUndo || []).forEach(u => { if (qtMap.has(u.id)) qtMap.get(u.id).rep = u.prevRep; });

    (log.addedAliasKeys || []).forEach(k => {
      if (sales.repAliases[k] === log.targetName) delete sales.repAliases[k];
    });

    sales.mergeHistory.splice(idx, 1);
    return log;
  }

  function mergeAllExactDuplicates(sales) {
    const { exactClusters } = detectDuplicateClusters(sales);
    let totalInv = 0, totalQt = 0, mergedGroups = 0;
    exactClusters.forEach(cl => {
      const log = mergeReps(sales, cl.members.map(m => m.name), cl.suggestedTarget, { saveAlias: true, reason: 'auto_exact' });
      totalInv += log.invUpdated;
      totalQt += log.qtUpdated;
      mergedGroups++;
    });
    return { mergedGroups, totalInv, totalQt };
  }

  // ---------- Client Merge Helper (improves Quote Conversion Accuracy!) ----------
  function mergeClients(sales, sourceNames, rawTargetName) {
    ensureSalesExtras(sales);
    const targetName = U().cleanDisplay(rawTargetName);
    if (!targetName) throw new Error('يرجى إدخال اسم العميل الموحد.');
    const srcNorm = new Set(sourceNames.map(n => U().normalizeArabic(n)));
    let invUpdated = 0, qtUpdated = 0;
    sales.invoices.forEach(i => {
      if (srcNorm.has(U().normalizeArabic(i.client)) && i.client !== targetName) { i.client = targetName; invUpdated++; }
    });
    sales.quotations.forEach(q => {
      if (srcNorm.has(U().normalizeArabic(q.client)) && q.client !== targetName) { q.client = targetName; qtUpdated++; }
    });
    sourceNames.forEach(n => {
      const k = U().normalizeArabic(n);
      if (k) sales.clientAliases[k] = targetName;
    });
    return { invUpdated, qtUpdated };
  }

  // ---------- Data Quality & Accuracy Auditor ----------
  function auditSalesData(sales) {
    ensureSalesExtras(sales);
    const dupInvMap = new Map();
    const dupQtMap = new Map();
    const mismatchedInvoices = [];
    const overpaidInvoices = [];
    const returnInvoices = [];
    const unassignedInvoices = [];
    const missingDates = [];

    sales.invoices.forEach(inv => {
      const noKey = U().normalizeArabic(inv.invoiceNo);
      if (noKey) {
        if (!dupInvMap.has(noKey)) dupInvMap.set(noKey, []);
        dupInvMap.get(noKey).push(inv);
      }
      const totM = U().toMinor(inv.total);
      const paidM = U().toMinor(inv.paid);
      const remM = U().toMinor(inv.remaining);
      if (totM >= 0 && Math.abs((paidM + remM) - totM) > 1) {
        mismatchedInvoices.push({
          id: inv.id, invoiceNo: inv.invoiceNo, client: inv.client,
          total: inv.total, paid: inv.paid, remaining: inv.remaining,
          diff: U().fromMinor((paidM + remM) - totM)
        });
      }
      if (totM >= 0 && paidM > totM + 1) {
        overpaidInvoices.push({ id: inv.id, invoiceNo: inv.invoiceNo, client: inv.client, overpaid: U().fromMinor(paidM - totM) });
      }
      if (totM < 0) returnInvoices.push(inv);
      if (!U().cleanDisplay(inv.rep) || U().repExactKey(inv.rep) === U().repExactKey('غير محدد')) unassignedInvoices.push(inv);
      if (!inv.date) missingDates.push({ type: 'فاتورة', no: inv.invoiceNo });
    });

    sales.quotations.forEach(qt => {
      const noKey = U().normalizeArabic(qt.quoteNo);
      if (noKey) {
        if (!dupQtMap.has(noKey)) dupQtMap.set(noKey, []);
        dupQtMap.get(noKey).push(qt);
      }
      if (!qt.date) missingDates.push({ type: 'عرض سعر', no: qt.quoteNo });
    });

    const duplicateInvoices = Array.from(dupInvMap.values()).filter(g => g.length > 1);
    const duplicateQuotes = Array.from(dupQtMap.values()).filter(g => g.length > 1);
    const dupReps = detectDuplicateClusters(sales);

    const issuesCount =
      duplicateInvoices.length +
      duplicateQuotes.length +
      mismatchedInvoices.length +
      dupReps.exactClusters.length +
      dupReps.fuzzyClusters.length +
      unassignedInvoices.length;

    return {
      duplicateInvoices,
      duplicateQuotes,
      mismatchedInvoices,
      overpaidInvoices,
      returnInvoices,
      unassignedInvoices,
      missingDates,
      dupReps,
      issuesCount,
      isClean: issuesCount === 0
    };
  }

  // ---------- High-Precision Sales, Rep & Quote Analytics ----------
  function invoiceStatus(inv) {
    const totM = U().toMinor(inv.total);
    const paidM = U().toMinor(inv.paid);
    const remM = U().toMinor(inv.remaining);
    if (totM < 0) return 'return';
    if (paidM > totM + 1) return 'overpaid';
    if (remM <= 1 && totM >= 0) return 'paid';
    if (paidM > 1) return 'partial';
    return 'unpaid';
  }

  function isCsvConvertedStatus(raw) {
    const st = U().normalizeArabic(raw);
    if (!st || /غير|لم |ملغي|مرفوض|مسوده|draft|reject|cancel|declin|unconvert|not |pending|open|sent|مرسل|انتظار/.test(st)) return false;
    return /مفوتر|محول|فاتوره|تم التحويل|منفذ|موافق|معتمد|invoiced|converted|won|approved/.test(st);
  }

  function buildClientInvoiceIndex(allInvoices) {
    const idx = new Map();
    allInvoices.forEach(inv => {
      const ck = U().clientKey(inv.client);
      if (!ck) return;
      if (!idx.has(ck)) idx.set(ck, { invoices: [], reps: new Set(), totalSalesMinor: 0, lastDate: '' });
      const e = idx.get(ck);
      e.invoices.push(inv);
      e.reps.add(U().cleanDisplay(inv.rep) || 'غير محدد');
      e.totalSalesMinor += U().toMinor(inv.total);
      if (inv.date && (!e.lastDate || inv.date >= e.lastDate)) e.lastDate = inv.date;
    });
    return idx;
  }

  function evaluateQuotes(sales, filteredQuotes) {
    const invIdx = buildClientInvoiceIndex(sales.invoices);
    return filteredQuotes.map(q => {
      const ck = U().clientKey(q.client);
      const match = ck ? invIdx.get(ck) : null;
      const qRepKey = U().repExactKey(q.rep);
      const csvConv = isCsvConvertedStatus(q.statusRaw);

      if (!match) {
        return {
          ...q,
          execCode: csvConv ? 'csv_converted' : 'not_executed',
          dealt: csvConv,
          executedAfter: false,
          sameRepExecuted: false,
          otherRepExecuted: false,
          execReps: [],
          execInvoicesValue: 0,
          daysToConvert: null
        };
      }

      const positiveInvs = match.invoices.filter(i => U().toMinor(i.total) >= 0);
      const afterInvs = positiveInvs.filter(i => !q.date || !i.date || i.date >= q.date);
      const execAfter = afterInvs.length > 0;
      const rel = execAfter ? afterInvs : positiveInvs;
      const sameRepInvs = rel.filter(i => U().repExactKey(i.rep) === qRepKey);
      const sameRepExec = execAfter && sameRepInvs.length > 0;
      const execReps = Array.from(new Set(rel.map(i => U().cleanDisplay(i.rep) || 'غير محدد')));
      const execValM = rel.reduce((s, i) => s + U().toMinor(i.total), 0);

      let daysToConvert = null;
      if (execAfter && q.date) {
        const earliest = afterInvs.filter(i => i.date).sort((a, b) => a.date.localeCompare(b.date))[0];
        if (earliest) {
          daysToConvert = Math.max(0, Math.round((new Date(earliest.date + 'T00:00:00') - new Date(q.date + 'T00:00:00')) / 86400000));
        }
      }

      const execCode = sameRepExec
        ? 'direct_same_rep'
        : execAfter
          ? 'cross_rep_executed'
          : 'existing_client';

      return {
        ...q,
        execCode,
        dealt: true,
        executedAfter: execAfter,
        sameRepExecuted: sameRepExec,
        otherRepExecuted: execAfter && !sameRepExec,
        execReps,
        execInvoicesValue: U().fromMinor(execValM),
        daysToConvert
      };
    });
  }

  function computeFullAnalytics(sales, filteredInvoices, filteredQuotes) {
    ensureSalesExtras(sales);
    const threshold = Number(sales.inactiveDays) || 60;

    // Global last invoice date per canonical client
    const globalClientLast = new Map();
    sales.invoices.forEach(i => {
      if (U().toMinor(i.total) < 0) return;
      const ck = U().clientKey(i.client);
      if (i.date && (!globalClientLast.has(ck) || i.date > globalClientLast.get(ck))) {
        globalClientLast.set(ck, i.date);
      }
    });

    // Summary totals using exact minor units
    let grossM = 0, returnsM = 0, netM = 0, paidM = 0, remM = 0, overdueM = 0;
    let paidCount = 0, partialCount = 0, unpaidCount = 0, overdueCount = 0, returnCount = 0, overpaidCount = 0;

    const repMap = new Map();
    const clientMap = new Map();
    const agingTotalsM = { b0: 0, b30: 0, b60: 0, b90: 0 };
    const monthMap = new Map();

    filteredInvoices.forEach(inv => {
      const tM = U().toMinor(inv.total);
      const pM = U().toMinor(inv.paid);
      const rM = U().toMinor(inv.remaining);
      const st = invoiceStatus(inv);
      const days = U().daysBetweenToday(inv.date);

      if (tM < 0) { returnsM += Math.abs(tM); returnCount++; }
      else grossM += tM;
      netM += tM;
      paidM += pM;
      remM += rM;

      if (st === 'paid') paidCount++;
      else if (st === 'partial') partialCount++;
      else if (st === 'overpaid') overpaidCount++;
      else if (st === 'unpaid') unpaidCount++;

      if (rM > 1) {
        if (days <= 30) agingTotalsM.b0 += rM;
        else if (days <= 60) agingTotalsM.b30 += rM;
        else if (days <= 90) agingTotalsM.b60 += rM;
        else agingTotalsM.b90 += rM;
        if (days > 30) { overdueCount++; overdueM += rM; }
      }

      // Monthly bucket
      if (inv.date && inv.date.length >= 7) {
        const ym = inv.date.slice(0, 7);
        if (!monthMap.has(ym)) monthMap.set(ym, { ym, salesM: 0, paidM: 0, quotesM: 0 });
        monthMap.get(ym).salesM += tM;
        monthMap.get(ym).paidM += pM;
      }

      // Rep bucket (deep-normalized key!)
      const repDisp = U().cleanDisplay(inv.rep) || 'غير محدد';
      const repK = U().repExactKey(repDisp);
      if (!repMap.has(repK)) {
        repMap.set(repK, {
          key: repK,
          name: sales.repAliases[repK] || repDisp,
          invCount: 0, returnCount: 0, paidCount: 0, partialCount: 0, unpaidCount: 0, overdueCount: 0,
          grossM: 0, returnsM: 0, netM: 0, paidM: 0, remM: 0, overdueM: 0,
          clients: new Map(), // ck -> lastDateWithThisRep
          lastDate: ''
        });
      }
      const rep = repMap.get(repK);
      rep.invCount++;
      if (tM < 0) { rep.returnsM += Math.abs(tM); rep.returnCount++; }
      else rep.grossM += tM;
      rep.netM += tM; rep.paidM += pM; rep.remM += rM;
      if (st === 'paid' || st === 'overpaid') rep.paidCount++;
      else if (st === 'partial') rep.partialCount++;
      else if (st === 'unpaid') rep.unpaidCount++;
      if (rM > 1 && days > 30) { rep.overdueCount++; rep.overdueM += rM; }
      if (inv.date && (!rep.lastDate || inv.date > rep.lastDate)) rep.lastDate = inv.date;

      const ck = U().clientKey(inv.client);
      if (ck && tM >= 0) {
        const prev = rep.clients.get(ck) || '';
        if (!prev || inv.date > prev) rep.clients.set(ck, inv.date);
      }

      // Client Balance bucket
      const cDisp = U().cleanDisplay(inv.client) || 'غير محدد';
      const cKey = `${ck}||${repK}`;
      if (!clientMap.has(cKey)) {
        clientMap.set(cKey, {
          client: cDisp, clientKey: ck, rep: rep.name, repKey: repK,
          invCount: 0, netM: 0, paidM: 0, remM: 0,
          b0M: 0, b30M: 0, b60M: 0, b90M: 0, lastDate: '',
          oldestDueDate: '', maxOverdueDays: 0
        });
      }
      const cb = clientMap.get(cKey);
      cb.invCount++; cb.netM += tM; cb.paidM += pM; cb.remM += rM;
      if (rM > 1) {
        if (days <= 30) cb.b0M += rM;
        else if (days <= 60) cb.b30M += rM;
        else if (days <= 90) cb.b60M += rM;
        else cb.b90M += rM;
        if (inv.date && (!cb.oldestDueDate || inv.date < cb.oldestDueDate)) {
          cb.oldestDueDate = inv.date;
        }
        if (days > cb.maxOverdueDays) cb.maxOverdueDays = days;
      }
      if (inv.date && (!cb.lastDate || inv.date > cb.lastDate)) cb.lastDate = inv.date;
    });

    // Evaluate Quotes accurately
    const evaluatedQuotes = evaluateQuotes(sales, filteredQuotes);
    const quoteRepMap = new Map();
    let qtTotalValueM = 0, qtExecValueM = 0, qtSameRepCount = 0, qtCrossRepCount = 0, qtExistingCount = 0, qtCsvCount = 0, qtNotExecCount = 0;

    evaluatedQuotes.forEach(q => {
      const qvM = U().toMinor(q.total);
      qtTotalValueM += qvM;
      if (q.date && q.date.length >= 7) {
        const ym = q.date.slice(0, 7);
        if (!monthMap.has(ym)) monthMap.set(ym, { ym, salesM: 0, paidM: 0, quotesM: 0 });
        monthMap.get(ym).quotesM += qvM;
      }
      if (q.execCode === 'direct_same_rep') { qtSameRepCount++; qtExecValueM += qvM; }
      else if (q.execCode === 'cross_rep_executed') { qtCrossRepCount++; qtExecValueM += qvM; }
      else if (q.execCode === 'existing_client') qtExistingCount++;
      else if (q.execCode === 'csv_converted') { qtCsvCount++; qtExecValueM += qvM; }
      else qtNotExecCount++;

      const rk = U().repExactKey(q.rep);
      const rDisp = sales.repAliases[rk] || U().cleanDisplay(q.rep) || 'غير محدد';
      if (!quoteRepMap.has(rk)) {
        quoteRepMap.set(rk, {
          key: rk, name: rDisp, count: 0, valueM: 0,
          sameRep: 0, crossRep: 0, existing: 0, csvConv: 0, notExec: 0,
          execValueM: 0, daysSum: 0, daysCount: 0
        });
      }
      const qr = quoteRepMap.get(rk);
      qr.count++; qr.valueM += qvM;
      if (q.execCode === 'direct_same_rep') { qr.sameRep++; qr.execValueM += qvM; }
      else if (q.execCode === 'cross_rep_executed') { qr.crossRep++; qr.execValueM += qvM; }
      else if (q.execCode === 'existing_client') qr.existing++;
      else if (q.execCode === 'csv_converted') { qr.csvConv++; qr.execValueM += qvM; }
      else qr.notExec++;
      if (q.daysToConvert !== null) { qr.daysSum += q.daysToConvert; qr.daysCount++; }

      // Ensure reps with only quotes also appear in repMap if desired
      if (!repMap.has(rk)) {
        repMap.set(rk, {
          key: rk, name: rDisp, invCount: 0, returnCount: 0, paidCount: 0, partialCount: 0, unpaidCount: 0, overdueCount: 0,
          grossM: 0, returnsM: 0, netM: 0, paidM: 0, remM: 0, overdueM: 0, clients: new Map(), lastDate: ''
        });
      }
    });

    const reps = Array.from(repMap.values()).map(r => {
      let activeWithRep = 0, activeWithCompany = 0;
      r.clients.forEach((repLast, ck) => {
        if (U().daysBetweenToday(repLast) <= threshold) activeWithRep++;
        if (U().daysBetweenToday(globalClientLast.get(ck) || '') <= threshold) activeWithCompany++;
      });
      const qr = quoteRepMap.get(r.key);
      const positiveCount = Math.max(0, r.invCount - r.returnCount);
      const collRate = r.netM > 0 ? (r.paidM / r.netM) * 100 : 0;
      return {
        key: r.key,
        name: r.name,
        invCount: r.invCount,
        returnCount: r.returnCount,
        paidCount: r.paidCount,
        partialCount: r.partialCount,
        unpaidCount: r.unpaidCount,
        overdueCount: r.overdueCount,
        grossSales: U().fromMinor(r.grossM),
        returns: U().fromMinor(r.returnsM),
        netSales: U().fromMinor(r.netM),
        totalPaid: U().fromMinor(r.paidM),
        totalRemaining: U().fromMinor(r.remM),
        overdueAmount: U().fromMinor(r.overdueM),
        avgInvoice: positiveCount > 0 ? U().fromMinor(Math.round(r.grossM / positiveCount)) : 0,
        collectionRate: U().round2(collRate),
        isOverpaid: r.netM > 0 && r.paidM > r.netM + 1,
        uniqueClients: r.clients.size,
        activeClientsRep: activeWithRep,
        activeClientsCompany: activeWithCompany,
        inactiveClients: Math.max(0, r.clients.size - activeWithCompany),
        lastDate: r.lastDate,
        quoteCount: qr ? qr.count : 0,
        quoteValue: qr ? U().fromMinor(qr.valueM) : 0,
        quoteSameRep: qr ? qr.sameRep : 0,
        quoteCrossRep: qr ? qr.crossRep : 0,
        quoteConvPct: qr && qr.count > 0 ? U().round2(((qr.sameRep + qr.csvConv) / qr.count) * 100) : 0,
        quoteValueConvPct: qr && qr.valueM > 0 ? U().round2((qr.execValueM / qr.valueM) * 100) : 0,
        avgDaysToConvert: qr && qr.daysCount > 0 ? Math.round(qr.daysSum / qr.daysCount) : null
      };
    }).sort((a, b) => b.netSales - a.netSales || b.quoteValue - a.quoteValue);

    const clients = Array.from(clientMap.values()).map(c => {
      const days = U().daysBetweenToday(c.lastDate);
      return {
        client: c.client,
        rep: c.rep,
        invCount: c.invCount,
        netSales: U().fromMinor(c.netM),
        paid: U().fromMinor(c.paidM),
        remaining: U().fromMinor(c.remM),
        b0: U().fromMinor(c.b0M),
        b30: U().fromMinor(c.b30M),
        b60: U().fromMinor(c.b60M),
        b90: U().fromMinor(c.b90M),
        oldestDueDate: c.oldestDueDate,
        maxOverdueDays: c.remM > 1 ? c.maxOverdueDays : 0,
        lastDate: c.lastDate,
        daysInactive: days,
        isActive: days <= threshold
      };
    }).sort((a, b) => b.remaining - a.remaining || b.netSales - a.netSales);

    const quoteReps = Array.from(quoteRepMap.values()).map(qr => ({
      name: qr.name,
      count: qr.count,
      value: U().fromMinor(qr.valueM),
      sameRep: qr.sameRep,
      crossRep: qr.crossRep,
      existing: qr.existing,
      csvConv: qr.csvConv,
      notExec: qr.notExec,
      directRate: qr.count > 0 ? U().round2(((qr.sameRep + qr.csvConv) / qr.count) * 100) : 0,
      totalExecRate: qr.count > 0 ? U().round2(((qr.sameRep + qr.crossRep + qr.csvConv) / qr.count) * 100) : 0,
      valueRate: qr.valueM > 0 ? U().round2((qr.execValueM / qr.valueM) * 100) : 0,
      avgDays: qr.daysCount > 0 ? Math.round(qr.daysSum / qr.daysCount) : null
    })).sort((a, b) => b.value - a.value);

    const monthlyTrend = Array.from(monthMap.values())
      .sort((a, b) => a.ym.localeCompare(b.ym))
      .slice(-12)
      .map(m => ({
        ym: m.ym,
        sales: U().fromMinor(m.salesM),
        paid: U().fromMinor(m.paidM),
        quotes: U().fromMinor(m.quotesM)
      }));

    const posInvCount = Math.max(0, filteredInvoices.length - returnCount);

    return {
      summary: {
        invoiceCount: filteredInvoices.length,
        positiveInvoiceCount: posInvCount,
        returnCount,
        paidCount, partialCount, unpaidCount, overdueCount, overpaidCount,
        grossSales: U().fromMinor(grossM),
        returnsTotal: U().fromMinor(returnsM),
        netSales: U().fromMinor(netM),
        totalPaid: U().fromMinor(paidM),
        totalRemaining: U().fromMinor(remM),
        overdueAmount: U().fromMinor(overdueM),
        avgInvoice: posInvCount > 0 ? U().fromMinor(Math.round(grossM / posInvCount)) : 0,
        collectionRate: netM > 0 ? U().round2((paidM / netM) * 100) : 0,
        uniqueClients: new Set(filteredInvoices.filter(i => U().toMinor(i.total) >= 0).map(i => U().clientKey(i.client))).size,
        activeReps: reps.filter(r => r.invCount > 0).length,
        aging: {
          b0: U().fromMinor(agingTotalsM.b0),
          b30: U().fromMinor(agingTotalsM.b30),
          b60: U().fromMinor(agingTotalsM.b60),
          b90: U().fromMinor(agingTotalsM.b90)
        },
        quoteCount: evaluatedQuotes.length,
        quoteValue: U().fromMinor(qtTotalValueM),
        quoteExecValue: U().fromMinor(qtExecValueM),
        qtSameRepCount, qtCrossRepCount, qtExistingCount, qtCsvCount, qtNotExecCount,
        qtDirectConvRate: evaluatedQuotes.length > 0 ? U().round2(((qtSameRepCount + qtCsvCount) / evaluatedQuotes.length) * 100) : 0,
        qtAnyConvRate: evaluatedQuotes.length > 0 ? U().round2(((qtSameRepCount + qtCrossRepCount + qtCsvCount) / evaluatedQuotes.length) * 100) : 0,
        qtValueConvRate: qtTotalValueM > 0 ? U().round2((qtExecValueM / qtTotalValueM) * 100) : 0
      },
      reps,
      clients,
      evaluatedQuotes,
      quoteReps,
      monthlyTrend
    };
  }

  global.CrcRepEngine = {
    ensureSalesExtras,
    resolveRepName,
    resolveClientName,
    getRawRepVariants,
    getCombinedReps,
    detectDuplicateClusters,
    mergeReps,
    undoMerge,
    mergeAllExactDuplicates,
    mergeClients,
    auditSalesData,
    invoiceStatus,
    evaluateQuotes,
    computeFullAnalytics
  };
})(window);
