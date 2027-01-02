/* ============================================================================
   MA PRO Cloud - Firebase Auth (Email/Password + Google) & Real-Time Firestore
   Zero-build ES Module using official Firebase Web SDK v11
   ============================================================================ */

import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js';
import {
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  GoogleAuthProvider,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  sendEmailVerification,
  sendPasswordResetEmail,
  signOut as fbSignOut
} from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  writeBatch,
  onSnapshot
} from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js';

const OWNER_ADMIN_EMAIL = 'hemdanm111@gmail.com';
const MAX_BATCH_OPS = 400;

let app = null;
let auth = null;
let db = null;
let config = null;

let currentUser = null;
let currentProfile = null;
let callbacks = {};
let unsubscribers = [];
let memberUnsubs = [];

// Diff-sync cache: maps collection/docKey -> canonical JSON string
let syncTimer = null;
let isApplyingRemote = false;
let initializedCloud = false;
const docHashes = {
  settings: '',
  custodyMeta: '',
  invoices: new Map(),
  quotations: new Map(),
  suppliersOps: new Map(),
  custodyTx: new Map()
};

function handleFirestoreError(error, operationType, path) {
  const u = auth?.currentUser;
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: u?.uid || null,
      email: u?.email || null,
      emailVerified: Boolean(u?.emailVerified),
      isAnonymous: Boolean(u?.isAnonymous),
      tenantId: u?.tenantId || null,
      providerInfo: (u?.providerData || []).map((p) => ({ providerId: p.providerId, email: p.email }))
    }
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  const out = new Error(errInfo.error);
  out.firestoreInfo = errInfo;
  return out;
}

function isBootstrappedUser(u) {
  return Boolean(u && u.email && u.email.toLowerCase() === OWNER_ADMIN_EMAIL && u.emailVerified === true);
}

function translateAuthError(err) {
  const code = err?.code || '';
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
  }
  if (code === 'auth/email-already-in-use') return 'هذا البريد الإلكتروني مسجل بالفعل — يمكنك تسجيل الدخول مباشرة.';
  if (code === 'auth/weak-password') return 'كلمة المرور ضعيفة — استخدم 6 أحرف أو أرقام على الأقل.';
  if (code === 'auth/invalid-email') return 'صيغة البريد الإلكتروني غير صحيحة.';
  if (code === 'auth/too-many-requests') return 'محاولات كثيرة متكررة — انتظر قليلاً ثم أعد المحاولة.';
  if (code === 'auth/network-request-failed') return 'تعذر الاتصال بالإنترنت — تحقق من الشبكة.';
  if (code === 'auth/popup-blocked') return 'تم حظر نافذة تسجيل الدخول — اسمح بالنوافذ المنبثقة أو افتح التطبيق في متصفح خارجي.';
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return 'تم إلغاء تسجيل الدخول بحساب Google.';
  if (code === 'auth/unauthorized-domain') return 'هذا النطاق غير مصرح له بتسجيل الدخول — أضفه في إعدادات Firebase Auth أو افتح الرابط الرسمي.';
  return err?.message || 'حدث خطأ أثناء المصادقة.';
}

function clampStr(v, max) {
  const s = v === null || v === undefined ? '' : String(v);
  return s.length > max ? s.slice(0, max) : s;
}

function safeHttpsUrl(v) {
  const s = clampStr(v, 2048);
  return /^https:\/\/.*/.test(s) ? s : '';
}

function safeDateStr(v) {
  const s = String(v || '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
}

function clampNum(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  if (n > 999999999) return 999999999;
  if (n < -999999999) return -999999999;
  return Math.round(n * 100) / 100;
}

function clampNonNegNum(v) {
  return Math.max(0, clampNum(v));
}

function cleanObj(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function buildSettingsDoc(state, uid) {
  const c = state.company || {};
  const safeCompany = {
    name: clampStr(c.name, 200),
    activity: clampStr(c.activity, 200),
    vatNo: clampStr(c.vatNo, 60),
    crNo: clampStr(c.crNo, 60),
    phone: clampStr(c.phone, 60),
    email: clampStr(c.email, 200),
    address: clampStr(c.address, 300),
    currency: clampStr(c.currency || 'ر.س', 20),
    footerNote: clampStr(c.footerNote, 300),
    logo: (() => {
      const s = clampStr(c.logo, 180000);
      return (s === '' || /^https:\/\/.*/.test(s) || /^data:image\/(png|jpeg|jpg|webp|gif);base64,/.test(s)) ? s : '';
    })(),
    printStyle: clampStr(c.printStyle || 'gold', 30)
  };
  return {
    company: safeCompany,
    inactiveDays: Math.round(Math.min(3650, Math.max(1, Number(state.sales?.inactiveDays) || 60))),
    repAliases: cleanObj(state.sales?.repAliases || {}),
    clientAliases: cleanObj(state.sales?.clientAliases || {}),
    mergeHistory: cleanObj((state.sales?.mergeHistory || []).slice(-100)),
    updatedAt: new Date().toISOString(),
    updatedByUid: uid
  };
}

function buildInvoiceDoc(inv, uid) {
  return {
    id: clampStr(inv.id, 128),
    invoiceNo: clampStr(inv.invoiceNo || 'INV', 100),
    date: safeDateStr(inv.date),
    client: clampStr(inv.client || 'غير محدد', 240),
    rep: clampStr(inv.rep || 'غير محدد', 160),
    total: clampNum(inv.total),
    paid: clampNum(inv.paid),
    remaining: clampNum(inv.remaining),
    notes: clampStr(inv.notes, 1000),
    payments: cleanObj((inv.payments || []).slice(0, 100)),
    updatedAt: new Date().toISOString(),
    updatedByUid: uid
  };
}

function buildQuoteDoc(q, uid) {
  return {
    id: clampStr(q.id, 128),
    quoteNo: clampStr(q.quoteNo || 'QT', 100),
    date: safeDateStr(q.date),
    client: clampStr(q.client || 'غير محدد', 240),
    rep: clampStr(q.rep || 'غير محدد', 160),
    total: clampNum(q.total),
    statusRaw: clampStr(q.statusRaw, 120),
    notes: clampStr(q.notes, 1000),
    updatedAt: new Date().toISOString(),
    updatedByUid: uid
  };
}

function buildSupplierOpDoc(op, uid) {
  return {
    id: clampStr(op.id, 128),
    date: safeDateStr(op.date),
    supplier: clampStr(op.supplier || 'غير محدد', 240),
    ref: clampStr(op.ref, 120),
    type: op.type === 'paid' ? 'paid' : 'debit',
    amount: clampNonNegNum(op.amount),
    notes: clampStr(op.notes, 1000),
    updatedAt: new Date().toISOString(),
    updatedByUid: uid
  };
}

function buildCustodyMetaDoc(state, uid) {
  const cu = state.custody || {};
  const vatEnabled = Boolean(cu.settings?.vatEnabled);
  const vatRateRaw = Number(cu.settings?.vatRate);
  const vatRate = Number.isFinite(vatRateRaw) ? Math.min(100, Math.max(0, vatRateRaw)) : 15;
  return {
    settings: { vatEnabled, vatRate },
    categories: {
      expense: cleanObj((cu.categories?.expense || []).slice(0, 200)),
      income: cleanObj((cu.categories?.income || []).slice(0, 200))
    },
    custodians: cleanObj((cu.custodians || []).slice(0, 50)),
    activeCustodianId: clampStr(cu.activeCustodianId || '', 128),
    updatedAt: new Date().toISOString(),
    updatedByUid: uid
  };
}

function buildCustodyTxDoc(tx, uid) {
  return {
    id: clampStr(tx.id, 128),
    custodianId: clampStr(tx.custodianId || 'cust_default', 128),
    date: safeDateStr(tx.date),
    type: tx.type === 'income' ? 'income' : 'expense',
    category: clampStr(tx.category, 160),
    amount: clampNonNegNum(tx.amount),
    party: clampStr(tx.party, 200),
    notes: clampStr(tx.notes, 1000),
    updatedAt: new Date().toISOString(),
    updatedByUid: uid
  };
}

function stripMeta(obj) {
  if (!obj) return '';
  const copy = { ...obj };
  delete copy.updatedAt;
  delete copy.updatedByUid;
  return JSON.stringify(copy);
}

function setSyncStatus(status, detail = '') {
  if (typeof callbacks.onSyncStatus === 'function') callbacks.onSyncStatus(status, detail);
}

function clearDataListeners() {
  unsubscribers.forEach((fn) => { try { fn(); } catch (_) {} });
  unsubscribers = [];
  memberUnsubs.forEach((fn) => { try { fn(); } catch (_) {} });
  memberUnsubs = [];
  initializedCloud = false;
}

function resetHashes() {
  docHashes.settings = '';
  docHashes.custodyMeta = '';
  docHashes.invoices.clear();
  docHashes.quotations.clear();
  docHashes.suppliersOps.clear();
  docHashes.custodyTx.clear();
}

async function ensureUserProfile(u) {
  const now = new Date().toISOString();
  const userRef = doc(db, 'users', u.uid);
  const privRef = doc(db, 'users_private', u.uid);
  const ownerFlag = isBootstrappedUser(u);

  let snap;
  try {
    snap = await getDocFromServer(userRef);
  } catch (err) {
    if (String(err?.message || '').toLowerCase().includes('the client is offline')) {
      console.warn('Firestore offline hint: check config/network.');
    }
    snap = await getDoc(userRef);
  }

  let profile;
  if (!snap.exists()) {
    profile = {
      uid: u.uid,
      displayName: clampStr(u.displayName || (u.email ? u.email.split('@')[0] : 'مستخدم'), 100),
      photoURL: safeHttpsUrl(u.photoURL || ''),
      role: ownerFlag ? 'admin' : 'viewer',
      active: ownerFlag ? true : false,
      isOwnerAdmin: ownerFlag ? true : false,
      createdAt: now,
      updatedAt: now
    };
    try {
      await setDoc(userRef, profile);
    } catch (err) {
      throw handleFirestoreError(err, 'create', `users/${u.uid}`);
    }
  } else {
    profile = snap.data();
    // Auto-elevate bootstrapped owner (including delayed email verification case)
    if (ownerFlag && (!profile.active || profile.role !== 'admin' || !profile.isOwnerAdmin)) {
      const fix = {
        ...profile,
        role: 'admin',
        active: true,
        isOwnerAdmin: true,
        updatedAt: now
      };
      try {
        await updateDoc(userRef, { role: 'admin', active: true, isOwnerAdmin: true, updatedAt: now });
        profile = fix;
      } catch (err) {
        console.warn('Could not auto-elevate owner profile:', err);
      }
    }
  }

  // Only write private verified email record when email is genuinely verified
  if (u.email && u.emailVerified === true) {
    try {
      const pSnap = await getDoc(privRef);
      if (!pSnap.exists()) {
        await setDoc(privRef, { uid: u.uid, email: u.email, createdAt: now, updatedAt: now });
      } else if (pSnap.data().email !== u.email) {
        await updateDoc(privRef, { email: u.email, updatedAt: now });
      }
    } catch (err) {
      handleFirestoreError(err, 'write', `users_private/${u.uid}`);
    }
  }

  return profile;
}

async function attachWorkspaceListeners() {
  clearDataListeners();
  resetHashes();

  const liveBucket = {
    settings: null,
    custodyMeta: null,
    invoices: [],
    quotations: [],
    suppliersOps: [],
    custodyTx: []
  };
  const ready = {
    settings: false,
    custodyMeta: false,
    invoices: false,
    quotations: false,
    suppliersOps: false,
    custodyTx: false
  };

  let emitTimer = null;
  const emit = () => {
    clearTimeout(emitTimer);
    emitTimer = setTimeout(() => {
      const allReady = Object.values(ready).every(Boolean);
      if (!allReady) return;
      isApplyingRemote = true;
      try {
        const isEmpty = !liveBucket.settings &&
          liveBucket.invoices.length === 0 &&
          liveBucket.quotations.length === 0 &&
          liveBucket.suppliersOps.length === 0 &&
          liveBucket.custodyTx.length === 0;
        if (typeof callbacks.onRemoteData === 'function') {
          callbacks.onRemoteData(liveBucket, { isFirstLoad: !initializedCloud, isEmpty });
        }
        initializedCloud = true;
        setSyncStatus('saved', 'متزامن سحابيًا');
      } finally {
        isApplyingRemote = false;
      }
    }, 80);
  };

  setSyncStatus('syncing', 'جاري الاتصال بالسحابة...');

  unsubscribers.push(onSnapshot(
    doc(db, 'ma_settings', 'company'),
    (snap) => {
      liveBucket.settings = snap.exists() ? snap.data() : null;
      docHashes.settings = liveBucket.settings ? stripMeta(liveBucket.settings) : '';
      ready.settings = true;
      emit();
    },
    (err) => {
      handleFirestoreError(err, 'get', 'ma_settings/company');
      setSyncStatus('error', 'خطأ في الصلاحيات أو الاتصال');
    }
  ));

  unsubscribers.push(onSnapshot(
    doc(db, 'ma_custody_meta', 'config'),
    (snap) => {
      liveBucket.custodyMeta = snap.exists() ? snap.data() : null;
      docHashes.custodyMeta = liveBucket.custodyMeta ? stripMeta(liveBucket.custodyMeta) : '';
      ready.custodyMeta = true;
      emit();
    },
    (err) => handleFirestoreError(err, 'get', 'ma_custody_meta/config')
  ));

  unsubscribers.push(onSnapshot(
    collection(db, 'ma_invoices'),
    (snap) => {
      liveBucket.invoices = snap.docs.map((d) => d.data());
      docHashes.invoices.clear();
      liveBucket.invoices.forEach((x) => docHashes.invoices.set(x.id, stripMeta(x)));
      ready.invoices = true;
      emit();
    },
    (err) => handleFirestoreError(err, 'list', 'ma_invoices')
  ));

  unsubscribers.push(onSnapshot(
    collection(db, 'ma_quotations'),
    (snap) => {
      liveBucket.quotations = snap.docs.map((d) => d.data());
      docHashes.quotations.clear();
      liveBucket.quotations.forEach((x) => docHashes.quotations.set(x.id, stripMeta(x)));
      ready.quotations = true;
      emit();
    },
    (err) => handleFirestoreError(err, 'list', 'ma_quotations')
  ));

  unsubscribers.push(onSnapshot(
    collection(db, 'ma_suppliers_ops'),
    (snap) => {
      liveBucket.suppliersOps = snap.docs.map((d) => d.data());
      docHashes.suppliersOps.clear();
      liveBucket.suppliersOps.forEach((x) => docHashes.suppliersOps.set(x.id, stripMeta(x)));
      ready.suppliersOps = true;
      emit();
    },
    (err) => handleFirestoreError(err, 'list', 'ma_suppliers_ops')
  ));

  unsubscribers.push(onSnapshot(
    collection(db, 'ma_custody_tx'),
    (snap) => {
      liveBucket.custodyTx = snap.docs.map((d) => d.data());
      docHashes.custodyTx.clear();
      liveBucket.custodyTx.forEach((x) => docHashes.custodyTx.set(x.id, stripMeta(x)));
      ready.custodyTx = true;
      emit();
    },
    (err) => handleFirestoreError(err, 'list', 'ma_custody_tx')
  ));

  if (currentUser) {
    unsubscribers.push(onSnapshot(
      doc(db, 'users', currentUser.uid),
      (snap) => {
        if (!snap.exists()) return;
        const nextProf = snap.data();
        const prevAdmin = isAdmin();
        const prevActive = Boolean(currentProfile?.active || isBootstrappedUser(currentUser));
        currentProfile = nextProf;
        const nowActive = Boolean(nextProf.active || isBootstrappedUser(currentUser));
        if (prevActive && !nowActive) {
          clearDataListeners();
          if (typeof callbacks.onAuthState === 'function') callbacks.onAuthState(getAuthSummary());
        } else if (prevAdmin !== isAdmin()) {
          if (isAdmin()) attachAdminMemberListener();
          else {
            memberUnsubs.forEach((fn) => { try { fn(); } catch (_) {} });
            memberUnsubs = [];
          }
          if (typeof callbacks.onAuthState === 'function') callbacks.onAuthState(getAuthSummary());
        }
      },
      (err) => handleFirestoreError(err, 'get', `users/${currentUser.uid}`)
    ));
  }

  if (isAdmin()) attachAdminMemberListener();
}

function attachAdminMemberListener() {
  memberUnsubs.forEach((fn) => { try { fn(); } catch (_) {} });
  memberUnsubs = [];
  memberUnsubs.push(onSnapshot(
    collection(db, 'users'),
    (snap) => {
      const pendingCount = snap.docs.map(d => d.data()).filter(u => !u.active).length;
      if (typeof callbacks.onPendingMembersCount === 'function') callbacks.onPendingMembersCount(pendingCount);
    },
    (err) => handleFirestoreError(err, 'list', 'users')
  ));
}

function normalizeRole(role) {
  if (role === 'admin') return 'admin';
  if (role === 'viewer') return 'viewer';
  if (role === 'editor' || role === 'member') return 'editor';
  return 'viewer';
}

function isAdmin() {
  if (isBootstrappedUser(currentUser)) return true;
  return Boolean(currentProfile && currentProfile.role === 'admin' && currentProfile.active === true);
}

function isActive() {
  if (isBootstrappedUser(currentUser)) return true;
  return Boolean(currentProfile && currentProfile.active === true);
}

function canWrite() {
  if (isAdmin()) return true;
  if (!isActive()) return false;
  return normalizeRole(currentProfile?.role) === 'editor';
}

function getAuthSummary() {
  const effectiveRole = isAdmin() ? 'admin' : normalizeRole(currentProfile?.role);
  return {
    ready: Boolean(app),
    signedIn: Boolean(currentUser),
    uid: currentUser?.uid || null,
    email: currentUser?.email || '',
    emailVerified: Boolean(currentUser?.emailVerified),
    displayName: currentProfile?.displayName || currentUser?.displayName || '',
    photoURL: currentProfile?.photoURL || currentUser?.photoURL || '',
    role: effectiveRole,
    canWrite: canWrite(),
    active: isActive(),
    isOwnerAdmin: Boolean(currentProfile?.isOwnerAdmin || isBootstrappedUser(currentUser))
  };
}

async function commitOps(ops) {
  for (let i = 0; i < ops.length; i += MAX_BATCH_OPS) {
    const batch = writeBatch(db);
    const slice = ops.slice(i, i + MAX_BATCH_OPS);
    slice.forEach((op) => {
      if (op.kind === 'set') batch.set(op.ref, op.data);
      else if (op.kind === 'delete') batch.delete(op.ref);
    });
    await batch.commit();
  }
}

async function pushDiffToCloud(state) {
  if (!currentUser || !isActive() || !initializedCloud || isApplyingRemote) return;
  if (!canWrite()) {
    setSyncStatus('saved', 'مشاهدة التقارير فقط');
    return;
  }
  const uid = currentUser.uid;
  const adminFlag = isAdmin();
  const ops = [];
  let blockedDeletes = 0;

  // Global config documents are strictly admin-writable
  if (adminFlag) {
    const setDocData = buildSettingsDoc(state, uid);
    const setHash = stripMeta(setDocData);
    if (setHash !== docHashes.settings) {
      ops.push({ kind: 'set', ref: doc(db, 'ma_settings', 'company'), data: setDocData, after: () => { docHashes.settings = setHash; } });
    }

    const cmDocData = buildCustodyMetaDoc(state, uid);
    const cmHash = stripMeta(cmDocData);
    if (cmHash !== docHashes.custodyMeta) {
      ops.push({ kind: 'set', ref: doc(db, 'ma_custody_meta', 'config'), data: cmDocData, after: () => { docHashes.custodyMeta = cmHash; } });
    }
  }

  const diffCollection = (colName, items, builder, hashMap) => {
    const seen = new Set();
    (items || []).forEach((it) => {
      if (!it || !it.id) return;
      const d = builder(it, uid);
      const h = stripMeta(d);
      seen.add(d.id);
      if (hashMap.get(d.id) !== h) {
        ops.push({ kind: 'set', ref: doc(db, colName, d.id), data: d, after: () => hashMap.set(d.id, h) });
      }
    });
    Array.from(hashMap.keys()).forEach((oldId) => {
      if (!seen.has(oldId)) {
        if (adminFlag) {
          ops.push({ kind: 'delete', ref: doc(db, colName, oldId), after: () => hashMap.delete(oldId) });
        } else {
          blockedDeletes++;
        }
      }
    });
  };

  diffCollection('ma_invoices', state.sales?.invoices, buildInvoiceDoc, docHashes.invoices);
  diffCollection('ma_quotations', state.sales?.quotations, buildQuoteDoc, docHashes.quotations);
  diffCollection('ma_suppliers_ops', state.suppliers?.operations, buildSupplierOpDoc, docHashes.suppliersOps);
  diffCollection('ma_custody_tx', state.custody?.transactions, buildCustodyTxDoc, docHashes.custodyTx);

  if (blockedDeletes > 0) {
    setSyncStatus('error', 'حذف السجلات السحابية مخصص للأدمن فقط');
  }
  if (!ops.length) return;

  setSyncStatus('saving', `جاري حفظ ${ops.length} تعديل سحابيًا...`);
  try {
    await commitOps(ops);
    ops.forEach((o) => o.after && o.after());
    setSyncStatus('saved', 'تم الحفظ والمزامنة سحابيًا');
  } catch (err) {
    handleFirestoreError(err, 'write', 'cloud-diff-sync');
    setSyncStatus('error', 'فشل الحفظ السحابي — تحقق من الاتصال أو الصلاحيات');
  }
}

function scheduleSync(state) {
  if (!currentUser || !isActive() || !initializedCloud || isApplyingRemote || !canWrite()) return;
  clearTimeout(syncTimer);
  setSyncStatus('saving', 'جاري الحفظ سحابيًا...');
  syncTimer = setTimeout(() => { pushDiffToCloud(state); }, 350);
}

async function uploadAllState(state) {
  if (!currentUser || !isActive()) throw new Error('يرجى تسجيل الدخول بحساب مفعّل أولاً.');
  if (!canWrite()) throw new Error('حسابك بصلاحية «مشاهدة التقارير فقط» — لا يمكنك رفع أو تعديل البيانات.');
  const uid = currentUser.uid;
  const adminFlag = isAdmin();
  const ops = [];
  if (adminFlag) {
    ops.push({ kind: 'set', ref: doc(db, 'ma_settings', 'company'), data: buildSettingsDoc(state, uid) });
    ops.push({ kind: 'set', ref: doc(db, 'ma_custody_meta', 'config'), data: buildCustodyMetaDoc(state, uid) });
  }
  (state.sales?.invoices || []).forEach((it) => { if (it?.id) ops.push({ kind: 'set', ref: doc(db, 'ma_invoices', String(it.id)), data: buildInvoiceDoc(it, uid) }); });
  (state.sales?.quotations || []).forEach((it) => { if (it?.id) ops.push({ kind: 'set', ref: doc(db, 'ma_quotations', String(it.id)), data: buildQuoteDoc(it, uid) }); });
  (state.suppliers?.operations || []).forEach((it) => { if (it?.id) ops.push({ kind: 'set', ref: doc(db, 'ma_suppliers_ops', String(it.id)), data: buildSupplierOpDoc(it, uid) }); });
  (state.custody?.transactions || []).forEach((it) => { if (it?.id) ops.push({ kind: 'set', ref: doc(db, 'ma_custody_tx', String(it.id)), data: buildCustodyTxDoc(it, uid) }); });

  setSyncStatus('saving', `جاري رفع ${ops.length} سجل إلى السحابة...`);
  try {
    await commitOps(ops);
    setSyncStatus('saved', 'تم رفع البيانات ومزامنتها سحابيًا');
    return ops.length;
  } catch (err) {
    handleFirestoreError(err, 'write', 'uploadAllState');
    setSyncStatus('error', 'فشل رفع البيانات إلى السحابة');
    throw err;
  }
}

async function init(cbs = {}) {
  callbacks = cbs;
  try {
    const res = await fetch('./firebase-applet-config.json', { cache: 'no-store' });
    if (!res.ok) throw new Error('firebase-applet-config.json missing');
    config = await res.json();
  } catch (err) {
    console.error('MA PRO Cloud config error:', err);
    if (typeof callbacks.onConfigError === 'function') callbacks.onConfigError(err);
    return;
  }

  app = initializeApp(config);
  auth = getAuth(app);
  db = getFirestore(app, config.firestoreDatabaseId);

  onAuthStateChanged(auth, async (u) => {
    clearDataListeners();
    currentUser = u;
    currentProfile = null;
    if (!u) {
      if (typeof callbacks.onAuthState === 'function') callbacks.onAuthState(getAuthSummary());
      return;
    }
    try {
      currentProfile = await ensureUserProfile(u);
      if (typeof callbacks.onAuthState === 'function') callbacks.onAuthState(getAuthSummary());
      if (isActive()) {
        await attachWorkspaceListeners();
      }
    } catch (err) {
      console.error('Auth profile init error:', err);
      if (typeof callbacks.onAuthError === 'function') callbacks.onAuthError('تعذر تحميل ملف الحساب السحابي — تحقق من الاتصال.');
      if (typeof callbacks.onAuthState === 'function') callbacks.onAuthState(getAuthSummary());
    }
  });
}

async function signInWithGoogle() {
  const standaloneUrl = new URL(window.location.href);
  if (standaloneUrl.hostname === '127.0.0.1') {
    standaloneUrl.hostname = 'localhost';
    window.location.replace(standaloneUrl.toString());
    return null;
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    const cred = await signInWithPopup(auth, provider);
    return cred.user;
  } catch (err) {
    const code = err?.code || '';
    const wrapped = new Error(translateAuthError(err));
    wrapped.code = code;
    wrapped.needsExternalBrowser = (window.self !== window.top) ||
      ['auth/popup-blocked', 'auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/unauthorized-domain'].includes(code);
    throw wrapped;
  }
}

async function signInWithEmail(email, password) {
  try {
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    return cred.user;
  } catch (err) {
    throw new Error(translateAuthError(err));
  }
}

async function signUpWithEmail(displayName, email, password) {
  try {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    if (displayName && displayName.trim()) {
      await updateProfile(cred.user, { displayName: clampStr(displayName.trim(), 100) });
    }
    try { await sendEmailVerification(cred.user); } catch (_) {}
    return cred.user;
  } catch (err) {
    throw new Error(translateAuthError(err));
  }
}

async function resendVerificationEmail() {
  if (!auth?.currentUser) throw new Error('لا توجد جلسة نشطة.');
  try {
    await sendEmailVerification(auth.currentUser);
  } catch (err) {
    throw new Error(translateAuthError(err));
  }
}

async function resetPassword(email) {
  try {
    await sendPasswordResetEmail(auth, email.trim());
  } catch (err) {
    throw new Error(translateAuthError(err));
  }
}

async function signOut() {
  clearDataListeners();
  clearTimeout(syncTimer);
  await fbSignOut(auth);
}

async function refreshProfile() {
  if (!currentUser) return getAuthSummary();
  try { await currentUser.reload(); } catch (_) {}
  currentUser = auth.currentUser || currentUser;
  currentProfile = await ensureUserProfile(currentUser);
  if (typeof callbacks.onAuthState === 'function') callbacks.onAuthState(getAuthSummary());
  if (isActive() && !initializedCloud) {
    await attachWorkspaceListeners();
  }
  return getAuthSummary();
}

async function listMembers() {
  if (!isAdmin()) throw new Error('هذه الصفحة مخصصة للأدمن فقط.');
  let usersSnap;
  try {
    usersSnap = await getDocs(collection(db, 'users'));
  } catch (err) {
    throw handleFirestoreError(err, 'list', 'users');
  }
  const privMap = new Map();
  try {
    const privSnap = await getDocs(collection(db, 'users_private'));
    privSnap.docs.forEach((d) => privMap.set(d.id, d.data().email || ''));
  } catch (err) {
    handleFirestoreError(err, 'list', 'users_private');
  }
  return usersSnap.docs.map((d) => {
    const u = d.data();
    return {
      ...u,
      role: normalizeRole(u.role),
      email: privMap.get(d.id) || ''
    };
  }).sort((a, b) => Number(Boolean(a.active)) - Number(Boolean(b.active)) || (a.displayName || '').localeCompare(b.displayName || '', 'ar'));
}

async function setMemberRole(uid, role) {
  if (!isAdmin()) throw new Error('صلاحية الأدمن مطلوبة.');
  const safeRole = ['admin', 'editor', 'viewer'].includes(role) ? role : 'viewer';
  const ref = doc(db, 'users', uid);
  try {
    await updateDoc(ref, { role: safeRole, updatedAt: new Date().toISOString() });
  } catch (err) {
    throw handleFirestoreError(err, 'update', `users/${uid}`);
  }
}

async function approveMember(uid, role = 'editor') {
  if (!isAdmin()) throw new Error('صلاحية الأدمن مطلوبة.');
  const safeRole = ['admin', 'editor', 'viewer'].includes(role) ? role : 'viewer';
  const ref = doc(db, 'users', uid);
  try {
    await updateDoc(ref, { active: true, role: safeRole, updatedAt: new Date().toISOString() });
  } catch (err) {
    throw handleFirestoreError(err, 'update', `users/${uid}`);
  }
}

async function setMemberActive(uid, active) {
  if (!isAdmin()) throw new Error('صلاحية الأدمن مطلوبة.');
  const ref = doc(db, 'users', uid);
  try {
    await updateDoc(ref, { active: Boolean(active), updatedAt: new Date().toISOString() });
  } catch (err) {
    throw handleFirestoreError(err, 'update', `users/${uid}`);
  }
}

async function deleteMember(uid) {
  if (!isAdmin()) throw new Error('صلاحية الأدمن مطلوبة.');
  try {
    await deleteDoc(doc(db, 'users', uid));
    await deleteDoc(doc(db, 'users_private', uid)).catch(() => {});
  } catch (err) {
    throw handleFirestoreError(err, 'delete', `users/${uid}`);
  }
}

window.MaCloud = {
  init,
  signInWithGoogle,
  signInWithEmail,
  signUpWithEmail,
  resendVerificationEmail,
  resetPassword,
  signOut,
  refreshProfile,
  getAuthSummary,
  isAdmin,
  isActive,
  canWrite,
  normalizeRole,
  scheduleSync,
  uploadAllState,
  listMembers,
  setMemberRole,
  approveMember,
  setMemberActive,
  deleteMember
};
