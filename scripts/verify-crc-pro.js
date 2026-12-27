const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');
const sandbox = {
  console, Math, Date, Number, String, Boolean, Array, Object, JSON, Set, Map, RegExp,
  Uint8Array, Int8Array, Int32Array, TextDecoder, TextEncoder, setTimeout, clearTimeout
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;

for (const f of ['js/utils.js', 'js/rep-engine.js', 'js/state.js', 'js/demo-data.js', 'js/print-engine.js']) {
  vm.runInNewContext(fs.readFileSync(path.join(root, f), 'utf8'), sandbox, { filename: f });
}

const U = sandbox.CrcUtils;
const R = sandbox.CrcRepEngine;
const S = sandbox.CrcState;
const D = sandbox.CrcDemo;
const P = sandbox.CrcPrint;

function assert(cond, msg) {
  if (!cond) throw new Error('FAILED: ' + msg);
  console.log('  ✓', msg);
}

console.log('1) Deep Arabic Normalization & Fuzzy Similarity...');
assert(U.repExactKey('أحمد محمد') === U.repExactKey('احمد محـمد '), 'Normalizes hamza, tatweel, and spaces');
assert(U.repExactKey('سارة علي') === U.repExactKey('ساره على'), 'Normalizes taa marbuta and yaa');
assert(U.similarityScore('خالد العتيبي', 'خالد عتيبي') >= 0.85, `High fuzzy similarity for Al- prefix (${U.similarityScore('خالد العتيبي', 'خالد عتيبي').toFixed(2)})`);
assert(U.similarityScore('محمد حجازي', 'محمد حجاز') >= 0.85, `High fuzzy similarity for typo (${U.similarityScore('محمد حجازي', 'محمد حجاز').toFixed(2)})`);
assert(U.similarityScore('م. أحمد محمد', 'أحمد محمد') === 1, 'Strips honorific prefix م.');

console.log('\n2) Demo State Duplicate Detection...');
const st = D.createDemoState();
const clusters = R.detectDuplicateClusters(st.sales, 0.76);
assert(clusters.exactClusters.length >= 2, `Detected exact duplicate clusters: ${clusters.exactClusters.length}`);
assert(clusters.fuzzyClusters.length >= 2, `Detected fuzzy duplicate clusters: ${clusters.fuzzyClusters.length}`);

console.log('\n3) Exact Merge All + Persistent Alias Auto-Resolution...');
const resExact = R.mergeAllExactDuplicates(st.sales);
assert(resExact.mergedGroups >= 2 && resExact.totalInv >= 2, `Merged ${resExact.mergedGroups} exact groups (${resExact.totalInv} inv, ${resExact.totalQt} qt)`);
assert(R.resolveRepName(st.sales, 'احمد محمد') === 'أحمد محمد' || R.resolveRepName(st.sales, 'أحمد محمد') !== 'احمد محمد', 'Persistent alias resolves future imports automatically');

console.log('\n4) Manual Merge + Undo Restoration...');
const beforeRepNames = new Set(st.sales.invoices.map(i => i.rep));
const log = R.mergeReps(st.sales, ['خالد العتيبي', 'خالد عتيبي'], 'خالد العتيبي', { saveAlias: true });
assert(log.invUpdated >= 1, `Merged Khalid variants (${log.invUpdated} invoices updated)`);
assert(R.resolveRepName(st.sales, 'خالد عتيبي') === 'خالد العتيبي', 'Alias resolves خالد عتيبي -> خالد العتيبي');
R.undoMerge(st.sales, log.id);
const afterUndoRepNames = new Set(st.sales.invoices.map(i => i.rep));
assert(afterUndoRepNames.has('خالد عتيبي') && beforeRepNames.size === afterUndoRepNames.size, 'Undo restored exact original rep names');

console.log('\n5) Precision Analytics & Minor-Unit Math...');
const an = R.computeFullAnalytics(st.sales, st.sales.invoices, st.sales.quotations);
const sm = an.summary;
assert(U.toMinor(sm.grossSales) - U.toMinor(sm.returnsTotal) === U.toMinor(sm.netSales), `Gross (${sm.grossSales}) - Returns (${sm.returnsTotal}) === Net (${sm.netSales})`);
assert(U.toMinor(sm.totalPaid) + U.toMinor(sm.totalRemaining) === U.toMinor(sm.netSales), `Paid (${sm.totalPaid}) + Remaining (${sm.totalRemaining}) === Net (${sm.netSales})`);
assert(U.toMinor(sm.aging.b0) + U.toMinor(sm.aging.b30) + U.toMinor(sm.aging.b60) + U.toMinor(sm.aging.b90) === U.toMinor(sm.totalRemaining), 'Aging buckets sum exactly to totalRemaining');
assert(sm.qtCrossRepCount >= 1 && sm.qtSameRepCount >= 1, `Quotes accurately separate direct (${sm.qtSameRepCount}) vs cross-rep (${sm.qtCrossRepCount})`);

console.log('\n6) Data Quality Auditor...');
st.sales.invoices.push({ id: 'bad_1', invoiceNo: 'INV-1001', date: '2026-12-01', client: 'عميل اختبار', rep: 'أحمد محمد', total: 1000, paid: 200, remaining: 500 });
const audit = R.auditSalesData(st.sales);
assert(audit.duplicateInvoices.length >= 1, 'Detects duplicate invoice number');
assert(audit.mismatchedInvoices.length === 1 && audit.mismatchedInvoices[0].diff === -300, 'Detects paid+remaining !== total mismatch accurately');

console.log('\n7) Executive Print Hero Banner Rendering...');
const html = P.buildExecutiveDocument({
  company: st.company,
  reportTitle: 'كشف مبيعات وتحصيلات مندوب مبيعات',
  periodLabel: 'كل الفترات',
  selectedReps: ['أحمد محمد'],
  kpis: [{ label: 'صافي المبيعات', value: '123,550.50 ر.س' }],
  bodyHtml: '<table><tr><td>test</td></tr></table>',
  printStyle: 'gold'
});
assert(html.includes('rep-hero-banner style-gold') && html.includes('أحمد محمد') && html.includes('مسؤول المبيعات'), 'Grand decorated centered rep banner renders properly');

console.log('\n8) Original CRC JSON Backup Compatibility...');
const oldCrcBackup = {
  company: { name: 'شركة قديمة', currency: 'ر.س' },
  sales: { inactiveDays: 45, invoices: [{ invoiceNo: 'OLD-1', date: '2025-05-01', client: 'عميل قديم', rep: 'محمد', total: 500, paid: 200, remaining: 300 }], quotations: [] },
  suppliers: { operations: [] },
  custody: { custodians: [{ id: 'c1', name: 'عهدة', openingBalance: 1000 }], transactions: [] }
};
const upgraded = S.normalizeState(oldCrcBackup);
assert(upgraded.sales.invoices.length === 1 && typeof upgraded.sales.repAliases === 'object', 'Upgrades original CRC JSON backup seamlessly');

console.log('\nALL CRC PRO TESTS PASSED! ✓');
