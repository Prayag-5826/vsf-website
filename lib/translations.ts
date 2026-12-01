// src/lib/translations.ts

export type Language = 'en' | 'hi';

export const translations = {
  en: {
    // Top Bar & Common
    appTitle: 'Vidhya Security Force',
    centralCommand: 'Central Command',
    searchPlaceholder: 'Search anything (Ctrl+K)...',
    signOut: 'Sign Out',
    save: 'Save',
    cancel: 'Cancel',
    delete: 'Delete',
    print: 'Print',
    loading: 'Loading...',

    // Navigation Labels
    navOperations: 'MAIN OPERATIONS',
    navStaff: 'STAFF & WAGES',
    navBilling: 'BILLING & FINANCE',
    navDashboard: 'Dashboard',
    navTelecaller: 'Telecaller Desk',
    navClients: 'Client Directory',
    navDocuments: 'Document Vault',
    navGuards: 'Guard Directory',
    navAttendance: 'Duty Muster Roll',
    navPayroll: 'Bulk Payroll Desk',
    navFieldApp: 'Field Mobile App',
    navSettings: 'Company Settings',
    navInvoices: 'Client Invoices',
    navQuotations: 'Quotations',

    // Attendance & Duties
    present: 'Present',
    halfDay: 'Half Day',
    absent: 'Absent',
    weeklyOff: 'Weekly Off',
    overtime: 'Overtime',
    markAllPresent: 'Mark All Present',
    importFromField: 'Import from Field App',
    dayShift: 'Day Shift',
    nightShift: 'Night Shift',
    advance: 'Cash Advance',

    // Slip & Payroll
    grossSalary: 'Gross Salary',
    totalDuties: 'Total Duties',
    netPayable: 'Net Payable',
    totalAdvances: 'Total Advances Deducted'
  },
  hi: {
    // Top Bar & Common
    appTitle: 'विद्या सिक्योरिटी फोर्स',
    centralCommand: 'कंट्रोल रूम',
    searchPlaceholder: 'खोजें (Ctrl+K)...',
    signOut: 'लॉगआउट करें',
    save: 'सुरक्षित करें',
    cancel: 'रद्द करें',
    delete: 'हटाएं',
    print: 'प्रिंट निकालें',
    loading: 'लोड हो रहा है...',

    // Navigation Labels
    navOperations: 'मुख्य काम',
    navStaff: 'गार्ड व सैलरी',
    navBilling: 'बिल व पेमेंट',
    navDashboard: 'डैशबोर्ड',
    navTelecaller: 'कॉलिंग डेस्क',
    navClients: 'पार्टी / क्लाइंट लिस्ट',
    navDocuments: 'दस्तावेज़',
    navGuards: 'गार्ड लिस्ट (सभी गार्ड)',
    navAttendance: 'हाज़िरी रजिस्टर (मस्टर)',
    navPayroll: 'सैलरी व बैंक पेमेंट',
    navFieldApp: 'मोबाइल हाज़िरी ऐप',
    navSettings: 'कंपनी सेटिंग्स व सील',
    navInvoices: 'पार्टी के बिल',
    navQuotations: 'रेट कोटेशन',

    // Attendance & Duties
    present: 'हाज़िर (P)',
    halfDay: 'आधा दिन (1/2)',
    absent: 'छुट्टी (A)',
    weeklyOff: 'वीकली ऑफ (WO)',
    overtime: 'ओवरटाइम',
    markAllPresent: 'सभी को हाज़िर करें',
    importFromField: 'फील्ड ऐप से हाज़िरी लाएं',
    dayShift: 'दिन शिफ्ट (Day)',
    nightShift: 'रात शिफ्ट (Night)',
    advance: 'एडवांस / उधार',

    // Slip & Payroll
    grossSalary: 'कुल मानदेय',
    totalDuties: 'कुल ड्यूटी',
    netPayable: 'शुद्ध देय राशि',
    totalAdvances: 'काटा गया एडवांस'
  }
};
