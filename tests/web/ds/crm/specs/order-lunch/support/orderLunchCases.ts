export const CRM_LUNCH_CASES = [
    { suffix: 'Paid', duration: 30, paid: true, expected: '30 хв · Оплачується як робочий час' },
    {
        suffix: 'Unpaid',
        duration: 45,
        paid: false,
        expected: '45 хв · Не оплачується — віднімається від робочого часу',
    },
    { suffix: 'None', duration: null, paid: false, expected: '—' },
] as const;
