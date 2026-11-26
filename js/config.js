/* إعدادات الاتصال بـ Supabase + الأدوار والصلاحيات */
window.MEC = window.MEC || {};
MEC.config = {
  SUPABASE_URL: 'https://nfqlfgiujcsccktqcpuh.supabase.co',
  SUPABASE_ANON_KEY:
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5mcWxmZ2l1amNzY2NrdHFjcHVoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjAyOTQ0NDcsImV4cCI6MjA3NTg3MDQ0N30.IqrKyzEIqHCupk51wCRPcce_X4sQMo4tyBvyu0_pgzw',
  CURRENCY: 'ل.س جديدة',

  // أدوار الموظفين (كما حدّدها المالك)
  ROLES: {
    owner:      'المالك',
    manager:    'مدير عمليات',
    editor:     'إدخال',
    support:    'دعم فني',
    accountant: 'محاسب',
    marketer:   'تسويق',
    viewer:     'مشاهد',
    ops_admin:  'أدمن (ناشرين وحسابات ودفع)',
    admin:      'مدير عام (كل صلاحيات المالك)',   // يُعامل كالمالك (احتياطي)
  },

  // أدوار محصورة: ما بتاخد BASE_CAPS ولا بتشوف إلا صفحاتها (لوحة القيادة والمالية والفريق مخفيين عنها)
  // ops_admin = طلبات الناشرين + ملفاتهم + مراجعة المحتوى + طلبات التعديل + حسابات التطبيق + طلبات الشراء
  //             + طلبات الإرجاع (يشوف ويرفض بس — الموافقة وطلبات السحب للمالك والمدير العام)
  RESTRICTED_ROLES: ['ops_admin'],

  // الصلاحيات لكل دور (المالك/المدير العام = كل شيء)
  ROLE_CAPS: {
    manager:    ['cohorts', 'groups', 'students', 'publishing', 'reports_all', 'attendance_all'],
    editor:     ['academic', 'cohorts', 'storage'],
    support:    ['groups', 'students', 'cohorts', 'publishing', 'payments_manual'],
    accountant: ['finance', 'payments_manual'],
  },
  // متاحة لكل موظف مهما كان دوره
  BASE_CAPS: ['dashboard', 'problems', 'reports_own', 'attendance'],
};
