/* ============================================================================
   CRC Pro - Core Utilities: Minor-Unit Math, Deep Arabic Normalization,
   Fuzzy Similarity (Levenshtein + Token Jaccard), CSV/Excel/JSON Helpers
   ============================================================================ */

(function (global) {
  'use strict';

  // Exact Minor-Unit Arithmetic (halalas/piasters) to eliminate float drift
  function toMinor(val) {
    const n = Number(val);
    if (!Number.isFinite(n)) return 0;
    return Math.round((n + Number.EPSILON) * 100);
  }
  function fromMinor(m) { return Math.round(m || 0) / 100; }
  function round2(v) { return fromMinor(toMinor(v)); }

  function fmtNum(val, decimals = 2) {
    const n = Number(val) || 0;
    const abs = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    return n < -0.0001 ? `-${abs}` : abs;
  }
  function fmtInt(val) { return Math.round(Number(val) || 0).toLocaleString('en-US'); }
  function fmtMoney(val, currency = 'ر.س') {
    return `\u2066${fmtNum(val)}\u2069 ${currency}`;
  }
  function fmtPct(val, decimals = 1) {
    const n = Number(val) || 0;
    return `\u2066${n.toFixed(decimals)}%\u2069`;
  }

  function esc(str) {
    return String(str === null || str === undefined ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function uid(prefix = 'id') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function todayISO() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function daysBetweenToday(isoDate) {
    if (!isoDate) return 9999;
    const t = new Date(isoDate + 'T00:00:00').getTime();
    if (Number.isNaN(t)) return 9999;
    const now = new Date(todayISO() + 'T00:00:00').getTime();
    return Math.max(0, Math.floor((now - t) / 86400000));
  }

  // ---------- Deep Arabic & English Normalization ----------
  function toLatinDigits(str) {
    const ar = '٠١٢٣٤٥٦٧٨٩';
    const fa = '۰۱۲۳۴۵۶۷۸۹';
    return String(str ?? '')
      .replace(/[٠-٩]/g, d => String(ar.indexOf(d)))
      .replace(/[۰-۹]/g, d => String(fa.indexOf(d)));
  }

  function cleanDisplay(str) {
    return String(str ?? '')
      .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF\u00A0]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function normalizeArabic(str) {
    return toLatinDigits(String(str ?? ''))
      // Invisible marks, bidi, tatweel, Arabic diacritics/tashkeel
      .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF\u0640\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
      .toLowerCase()
      // Unify Arabic letter variants
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/[ىئ]/g, 'ي')
      .replace(/ؤ/g, 'و')
      // Normalize punctuation to spaces
      .replace(/[.,\/#!$%\^&\*;:{}=\-_`~()"'«»؟،؛|]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // Strips optional Arabic/English titles & prefixes for smart similarity comparison
  function stripRepPrefixes(norm) {
    return norm
      .replace(/^(م|أ|ا|د|س|mr|mrs|ms|eng|dr|rep|sales|مندوب|مسؤول|مسئول|استاذ|الاستاذ|مهندس|المهندس|دكتور|الدكتور|كابتن|الاخ|ابو)\s+/g, '')
      .replace(/\s+(مندوب|مبيعات|sales|rep)$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function repExactKey(raw) {
    const cleaned = cleanDisplay(raw);
    if (!cleaned) return normalizeArabic('غير محدد');
    return normalizeArabic(cleaned) || normalizeArabic('غير محدد');
  }

  function repFuzzyKey(raw) {
    const base = stripRepPrefixes(repExactKey(raw));
    // Strip leading "ال" from tokens for comparing "العتيبي" vs "عتيبي"
    return base.split(' ').map(t => (t.length > 4 && t.startsWith('ال')) ? t.slice(2) : t).join(' ').trim();
  }

  function clientKey(raw) {
    const norm = normalizeArabic(raw);
    // Unify common Arabic company words for reliable quote-to-invoice matching
    return norm
      .replace(/^(شركه|مؤسسه|مجموعه|متجر|مصنع|مكتب|معرض|مركز|محل|محلات)\s+/g, '')
      .replace(/\s+(للتجاره|التجاريه|للمقاولات|العامه|المحدوده|ذ\.?م\.?م|llc|ltd|est|co|company)$/g, '')
      .replace(/\s+/g, ' ')
      .trim() || norm;
  }

  // ---------- Fuzzy String Similarity (Levenshtein + Token Jaccard) ----------
  function levenshtein(a, b) {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    const v0 = new Int32Array(b.length + 1);
    const v1 = new Int32Array(b.length + 1);
    for (let i = 0; i <= b.length; i++) v0[i] = i;
    for (let i = 0; i < a.length; i++) {
      v1[0] = i + 1;
      for (let j = 0; j < b.length; j++) {
        const cost = a[i] === b[j] ? 0 : 1;
        v1[j + 1] = Math.min(v1[j] + 1, v0[j + 1] + 1, v0[j] + cost);
      }
      v0.set(v1);
    }
    return v0[b.length];
  }

  function similarityScore(nameA, nameB) {
    const a = repFuzzyKey(nameA);
    const b = repFuzzyKey(nameB);
    if (!a || !b) return 0;
    if (a === b) return 1;

    // 1. Character similarity (Levenshtein)
    const maxLen = Math.max(a.length, b.length);
    const levSim = maxLen > 0 ? 1 - levenshtein(a, b) / maxLen : 0;

    // 2. Token overlap (handles "أحمد محمد" vs "أحمد محمد علي")
    const tokA = a.split(' ').filter(Boolean);
    const tokB = b.split(' ').filter(Boolean);
    const setA = new Set(tokA);
    const setB = new Set(tokB);
    let inter = 0;
    setA.forEach(t => { if (setB.has(t)) inter++; });
    const union = new Set([...setA, ...setB]).size;
    const jaccard = union > 0 ? inter / union : 0;

    // 3. Containment bonus for partial name where first name matches (e.g., "خالد سعيد" inside "خالد سعيد الحربي")
    const minTok = Math.min(tokA.length, tokB.length);
    let containBonus = 0;
    if (minTok >= 2 && inter === minTok) {
      containBonus = 0.88;
    } else if (minTok === 1 && tokA[0] === tokB[0] && Math.max(tokA.length, tokB.length) === 2 && tokA[0].length >= 3) {
      containBonus = 0.72;
    }

    // 4. First-token match + close second token (catches typos like "محمد حجازى" vs "محمد حجاز")
    let prefixBonus = 0;
    if (tokA.length >= 2 && tokB.length >= 2 && tokA[0] === tokB[0]) {
      const m2 = Math.max(tokA[1].length, tokB[1].length);
      const s2 = m2 > 0 ? 1 - levenshtein(tokA[1], tokB[1]) / m2 : 0;
      if (s2 >= 0.72) prefixBonus = Math.max(prefixBonus, 0.78 + (s2 - 0.72) * 0.6);
    }

    return Math.min(0.99, Math.max(levSim, jaccard, containBonus, prefixBonus));
  }

  // ---------- Clean Number & Date Parsing ----------
  function parseCleanNumber(raw) {
    if (raw === null || raw === undefined) return null;
    let s = toLatinDigits(String(raw)).trim();
    if (!s) return null;
    const isParenNeg = /^\(.*\)$/.test(s);
    s = s.replace(/[^\d.,\-]/g, '');
    if (!s) return null;
    // Handle European decimal comma vs thousands comma
    if (s.includes(',') && s.includes('.')) {
      if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.');
      else s = s.replace(/,/g, '');
    } else if (s.includes(',')) {
      const parts = s.split(',');
      if (parts.length === 2 && parts[1].length <= 2) s = s.replace(',', '.');
      else s = s.replace(/,/g, '');
    }
    const num = Number(s);
    if (!Number.isFinite(num)) return null;
    return isParenNeg ? -Math.abs(num) : num;
  }

  function parseDateISO(val, order = 'auto') {
    const s = toLatinDigits(String(val ?? '')).trim();
    if (!s) return '';
    // Excel serial number (e.g. 45678)
    if (/^\d{5}$/.test(s)) {
      const d = new Date((Number(s) - 25569) * 86400 * 1000);
      if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
    }
    const ymd = s.match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})/);
    if (ymd) return `${ymd[1]}-${ymd[2].padStart(2, '0')}-${ymd[3].padStart(2, '0')}`;
    const dmy = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/);
    if (dmy) {
      let a = Number(dmy[1]), b = Number(dmy[2]), y = dmy[3];
      let d = a, m = b;
      if (order === 'mdy') { m = a; d = b; }
      else if (order === 'auto' && a <= 12 && b > 12) { m = a; d = b; }
      if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
        return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      }
    }
    const dt = new Date(s);
    if (!Number.isNaN(dt.getTime()) && dt.getFullYear() >= 1990 && dt.getFullYear() <= 2100) {
      return dt.toISOString().slice(0, 10);
    }
    return '';
  }

  // ---------- RFC-4180 CSV Parsing & Arabic Encoding Auto-Detection ----------
  function decodeCsvBuffer(buffer) {
    try {
      const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(buffer);
      const replCount = (utf8.match(/\uFFFD/g) || []).length;
      if (replCount === 0) return { text: utf8.replace(/^\uFEFF/, ''), encoding: 'utf-8' };
      const win1256 = new TextDecoder('windows-1256').decode(buffer);
      return { text: win1256.replace(/^\uFEFF/, ''), encoding: 'windows-1256' };
    } catch {
      return { text: new TextDecoder('utf-8').decode(buffer), encoding: 'utf-8' };
    }
  }

  function detectDelimiter(text) {
    const first = (text.split(/\r?\n/).find(l => l.trim().length > 0) || '');
    const counts = { ',': 0, ';': 0, '\t': 0 };
    let inQ = false;
    for (const ch of first) {
      if (ch === '"') inQ = !inQ;
      else if (!inQ && counts[ch] !== undefined) counts[ch]++;
    }
    return Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0] || ',';
  }

  function parseCsv(text, delimiter = null) {
    const delim = delimiter || detectDelimiter(text);
    const rows = [];
    let row = [], cell = '', inQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      const next = text[i + 1];
      if (inQuotes) {
        if (ch === '"' && next === '"') { cell += '"'; i++; }
        else if (ch === '"') inQuotes = false;
        else cell += ch;
      } else {
        if (ch === '"') inQuotes = true;
        else if (ch === delim) { row.push(cell); cell = ''; }
        else if (ch === '\r' && next === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; i++; }
        else if (ch === '\n' || ch === '\r') { row.push(cell); rows.push(row); row = []; cell = ''; }
        else cell += ch;
      }
    }
    if (cell.length > 0 || row.length > 0) { row.push(cell); rows.push(row); }
    const cleanRows = rows.filter(r => r.some(c => cleanDisplay(c) !== ''));
    return { headers: cleanRows[0] || [], rows: cleanRows.slice(1), delimiter: delim };
  }

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportCSV(filename, headers, rows) {
    const cellEsc = v => {
      const s = String(v === null || v === undefined ? '' : v);
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const body = [headers.map(cellEsc).join(','), ...rows.map(r => r.map(cellEsc).join(','))].join('\r\n');
    downloadFile(filename.endsWith('.csv') ? filename : `${filename}.csv`, '\uFEFF' + body, 'text/csv;charset=utf-8');
  }

  function exportJSON(filename, obj) {
    downloadFile(filename.endsWith('.json') ? filename : `${filename}.json`, JSON.stringify(obj, null, 2), 'application/json;charset=utf-8');
  }

  global.CrcUtils = {
    toMinor, fromMinor, round2, fmtNum, fmtInt, fmtMoney, fmtPct,
    esc, uid, todayISO, daysBetweenToday,
    toLatinDigits, cleanDisplay, normalizeArabic, stripRepPrefixes,
    repExactKey, repFuzzyKey, clientKey, similarityScore,
    parseCleanNumber, parseDateISO, decodeCsvBuffer, detectDelimiter, parseCsv,
    downloadFile, exportCSV, exportJSON
  };
})(window);
