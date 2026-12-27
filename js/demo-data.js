/* ============================================================================
   CRC Pro - Rich Arabic Demo Dataset
   Includes intentional realistic duplicate sales rep spellings (hamza/taa marbuta/
   partial names/titles) so the Smart Duplicate Detector shines immediately!
   ============================================================================ */

(function (global) {
  'use strict';

  function daysAgo(n) {
    const d = new Date();
    d.setDate(d.getDate() - n);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function createDemoState() {
    const s = global.CrcState.createDefaultState();
    s.company = {
      name: 'شركة الرواد التجارية المتكاملة',
      activity: 'تجارة الجملة والتوريدات والمشاريع',
      vatNo: '310456789000003',
      crNo: '1010789456',
      phone: '0509876543',
      email: 'sales@alruwad-crc.sa',
      address: 'الرياض - حي العليا - طريق الملك فهد',
      currency: 'ر.س',
      footerNote: 'تقرير مالي رسمي — تم التحقق من دقة العمليات عبر نظام CRC Pro',
      logo: '',
      printStyle: 'gold'
    };

    // Intentional realistic variants for Smart Merge Showcase:
    // - "أحمد محمد" / "احمد محمد" / "م. أحمد محـمد" (exact Arabic normalized duplicates!)
    // - "خالد العتيبي" / "خالد عتيبي" (fuzzy Al- prefix similarity!)
    // - "سارة علي" / "ساره على" (exact normalized taa marbuta & yaa duplicates!)
    // - "محمد حجازي" / "محمد حجاز" (fuzzy typo similarity!)
    s.sales.invoices = [
      { id: 'inv_1', invoiceNo: 'INV-1001', date: daysAgo(98), client: 'شركة النور التجارية', rep: 'أحمد محمد', total: 42500.00, paid: 42500.00, remaining: 0, notes: 'توريد أجهزة مكتبية', payments: [] },
      { id: 'inv_2', invoiceNo: 'INV-1002', date: daysAgo(85), client: 'مؤسسة الأفق للمقاولات', rep: 'احمد محمد', total: 28750.50, paid: 18000.00, remaining: 10750.50, notes: 'دفعة أولى', payments: [] },
      { id: 'inv_3', invoiceNo: 'INV-1003', date: daysAgo(74), client: 'مجموعة المدار الحديث', rep: 'خالد العتيبي', total: 64200.00, paid: 64200.00, remaining: 0, notes: '', payments: [] },
      { id: 'inv_4', invoiceNo: 'INV-1004', date: daysAgo(62), client: 'شركة البناء المتقدم', rep: 'سارة علي', total: 19800.00, paid: 10000.00, remaining: 9800.00, notes: 'مستحقة السداد', payments: [] },
      { id: 'inv_5', invoiceNo: 'INV-1005', date: daysAgo(50), client: 'متجر الريادة الإلكتروني', rep: 'محمد حجازي', total: 33400.00, paid: 33400.00, remaining: 0, notes: '', payments: [] },
      { id: 'inv_6', invoiceNo: 'INV-1006', date: daysAgo(44), client: 'شركة النور التجارية', rep: 'م. أحمد محـمد', total: 15900.00, paid: 15900.00, remaining: 0, notes: 'توريد إضافي', payments: [] },
      { id: 'inv_7', invoiceNo: 'INV-1007', date: daysAgo(37), client: 'مصنع الخليج للصناعات', rep: 'خالد عتيبي', total: 51600.00, paid: 25000.00, remaining: 26600.00, notes: 'آجل 30 يوم', payments: [] },
      { id: 'inv_8', invoiceNo: 'INV-1008', date: daysAgo(29), client: 'مؤسسة الواحة الطبية', rep: 'ساره على', total: 27300.00, paid: 27300.00, remaining: 0, notes: '', payments: [] },
      { id: 'inv_9', invoiceNo: 'INV-1009', date: daysAgo(19), client: 'شركة طيبة للتطوير', rep: 'محمد حجاز', total: 22150.00, paid: 8000.00, remaining: 14150.00, notes: 'توريد مرحلة 1', payments: [] },
      { id: 'inv_10', invoiceNo: 'INV-1010', date: daysAgo(12), client: 'مؤسسة الأفق للمقاولات', rep: 'أحمد محمد', total: 38900.00, paid: 38900.00, remaining: 0, notes: '', payments: [] },
      { id: 'inv_11', invoiceNo: 'INV-1011', date: daysAgo(7), client: 'مجموعة المدار الحديث', rep: 'خالد العتيبي', total: 18450.00, paid: 0, remaining: 18450.00, notes: 'آجل', payments: [] },
      { id: 'inv_12', invoiceNo: 'INV-1012', date: daysAgo(4), client: 'شركة النور التجارية', rep: 'أحمد محمد', total: -2500.00, paid: -2500.00, remaining: 0, notes: 'إشعار دائن / مرتجع بضاعة', payments: [] },
      { id: 'inv_13', invoiceNo: 'INV-1013', date: daysAgo(2), client: 'شركة القمة للخدمات', rep: 'سارة علي', total: 41200.00, paid: 20000.00, remaining: 21200.00, notes: 'دفع جزئي', payments: [] }
    ];

    s.sales.quotations = [
      { id: 'qt_1', quoteNo: 'QT-501', date: daysAgo(105), client: 'شركة النور التجارية', rep: 'أحمد محمد', total: 42500, statusRaw: 'محول', notes: '' },
      { id: 'qt_2', quoteNo: 'QT-502', date: daysAgo(88), client: 'مؤسسة الأفق للمقاولات', rep: 'احمد محمد', total: 30000, statusRaw: 'مفوتر', notes: '' },
      { id: 'qt_3', quoteNo: 'QT-503', date: daysAgo(58), client: 'مصنع الخليج للصناعات', rep: 'خالد العتيبي', total: 55000, statusRaw: 'مرسل', notes: '' },
      { id: 'qt_4', quoteNo: 'QT-504', date: daysAgo(35), client: 'مؤسسة الواحة الطبية', rep: 'سارة علي', total: 27300, statusRaw: 'محول', notes: '' },
      { id: 'qt_5', quoteNo: 'QT-505', date: daysAgo(24), client: 'شركة طيبة للتطوير', rep: 'محمد حجازي', total: 45000, statusRaw: 'قيد المتابعة', notes: '' },
      { id: 'qt_6', quoteNo: 'QT-506', date: daysAgo(16), client: 'شركة أفق جديدة للاتصالات', rep: 'خالد عتيبي', total: 68000, statusRaw: 'مرسل', notes: 'عميل جديد' },
      { id: 'qt_7', quoteNo: 'QT-507', date: daysAgo(10), client: 'شركة القمة للخدمات', rep: 'أحمد محمد', total: 41200, statusRaw: 'مرسل', notes: 'نفذ عبر سارة' },
      { id: 'qt_8', quoteNo: 'QT-508', date: daysAgo(5), client: 'مؤسسة التميز العقارية', rep: 'ساره على', total: 32000, statusRaw: 'مرسل', notes: '' }
    ];

    s.suppliers.operations = [
      { id: 'sp_1', date: daysAgo(45), supplier: 'شركة التقنية المتحدة للتوريدات', ref: 'SUP-881', type: 'debit', amount: 85000, notes: 'مشتريات أجهزة' },
      { id: 'sp_2', date: daysAgo(30), supplier: 'شركة التقنية المتحدة للتوريدات', ref: 'PAY-104', type: 'paid', amount: 55000, notes: 'حوالة بنكية' },
      { id: 'sp_3', date: daysAgo(20), supplier: 'مؤسسة النقل السريع', ref: 'TRN-302', type: 'debit', amount: 14200, notes: 'شحن بضائع للمناطق' },
      { id: 'sp_4', date: daysAgo(12), supplier: 'مؤسسة النقل السريع', ref: 'PAY-118', type: 'paid', amount: 14200, notes: 'سداد كامل' },
      { id: 'sp_5', date: daysAgo(8), supplier: 'مصنع التغليف الحديث', ref: 'PKG-772', type: 'debit', amount: 22400, notes: 'كراتين ومواد تغليف' }
    ];

    s.custody.custodians = [
      { id: 'cust_1', name: 'عهدة المقر الرئيسي', role: 'مدير إداري', openingBalance: 25000, openingDate: daysAgo(60), phone: '0551234567', department: 'الإدارة' },
      { id: 'cust_2', name: 'عهدة المندوبين والميدان', role: 'مشرف مبيعات', openingBalance: 12000, openingDate: daysAgo(45), phone: '0547654321', department: 'المبيعات' }
    ];
    s.custody.activeCustodianId = 'cust_1';
    s.custody.transactions = [
      { id: 'tx_1', custodianId: 'cust_1', date: daysAgo(40), type: 'expense', category: 'وقود ومواصلات', amount: 1850, party: 'محطة الدريس', notes: 'وقود سيارات التوزيع' },
      { id: 'tx_2', custodianId: 'cust_1', date: daysAgo(26), type: 'expense', category: 'ضيافة ومأكولات', amount: 940, party: 'متفرقات', notes: 'ضيافة اجتماعات العملاء' },
      { id: 'tx_3', custodianId: 'cust_1', date: daysAgo(15), type: 'expense', category: 'قرطاسية ومكتبية', amount: 1420, party: 'مكتبة جرير', notes: 'أحبار وأوراق طباعة' },
      { id: 'tx_4', custodianId: 'cust_1', date: daysAgo(9), type: 'income', category: 'تغذية عهدة', amount: 8000, party: 'الإدارة المالية', notes: 'دفعة تعزيز العهدة' },
      { id: 'tx_5', custodianId: 'cust_2', date: daysAgo(18), type: 'expense', category: 'شحن وتوصيل', amount: 2300, party: 'شركة الشحن', notes: 'شحن عينات للعملاء' },
      { id: 'tx_6', custodianId: 'cust_2', date: daysAgo(5), type: 'expense', category: 'اتصالات وإنترنت', amount: 650, party: 'STC', notes: 'باقات إنترنت المناديب' }
    ];

    return s;
  }

  global.CrcDemo = { createDemoState };
})(window);
