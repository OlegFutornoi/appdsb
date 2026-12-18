export interface DemoTenantProfileSpec {
    name: string;
    prefixOrderNames: string;
    description: string;
}

export interface DemoStaffAccountSpec {
    id: string;
    role: 'tenant_admin' | 'agent' | 'sales';
    name: string;
    email: string;
    phone: string;
    password: string;
}

export interface DemoStoreSpec {
    id: string;
    name: string;
    shopNumber: string;
    city: string;
    region: string;
    street: string;
    houseNumber: string;
    openTime: string;
    closeTime: string;
    isActive: boolean;
    hrModeration: boolean;
    hourlyRatesByCategoryName: Record<string, string>;
}

export interface DemoContactSpec {
    id: string;
    role: 'hr' | 'supervisor';
    storeId: string;
    name: string;
    email: string;
    phone: string;
    isPrimary?: boolean;
}

export interface DemoContractorSpec {
    id: string;
    firstName: string;
    lastName: string;
    phone: string;
    primaryStoreId: string;
    categoryNames: string[];
    demoNote: string;
}

export const DEMO_TENANT_PROFILE: DemoTenantProfileSpec = {
    name: 'DEMO Retail Group',
    prefixOrderNames: 'DEMO',
    description: 'Демонстраційний тенант ДоСправи.Бізнес для презентацій сейлзам.',
};

export const DEMO_STAFF_ACCOUNTS: DemoStaffAccountSpec[] = [
    {
        id: 'D2.1',
        role: 'tenant_admin',
        name: 'Олександр Демо-Адмін',
        email: 'demo.admin@dospravy-demo.test',
        phone: '+380999635001',
        password: 'DemoPass2026!',
    },
    {
        id: 'D2.2',
        role: 'tenant_admin',
        name: 'Марія Сейлз-Демо',
        email: 'demo.sales@dospravy-demo.test',
        phone: '+380999635002',
        password: 'DemoPass2026!',
    },
    {
        id: 'D2.3',
        role: 'agent',
        name: 'Ірина Демо-Агент',
        email: 'demo.agent@dospravy-demo.test',
        phone: '+380999635003',
        password: 'DemoPass2026!',
    },
];

export const DEMO_CATEGORY_NAMES = [
    'Касир торговельного залу',
    'Продавець продовольчих товарів',
    'Комплектувальник товарів інтернет-замовлень',
    'Приймальник товарів',
    'Вантажник',
] as const;

export const DEMO_STORES: DemoStoreSpec[] = [
    {
        id: 'D3.1',
        name: 'DEMO Маркет №1 — Київ, вул. Хрещатик, 22',
        shopNumber: 'DM-01',
        city: 'Київ',
        region: 'Київська область',
        street: 'вул. Хрещатик',
        houseNumber: '22',
        openTime: '08:00',
        closeTime: '22:00',
        isActive: true,
        hrModeration: false,
        hourlyRatesByCategoryName: {
            'Касир торговельного залу': '190.00',
            'Продавець продовольчих товарів': '180.00',
            'Комплектувальник товарів інтернет-замовлень': '200.00',
            'Приймальник товарів': '210.00',
            Вантажник: '200.00',
        },
    },
    {
        id: 'D3.2',
        name: 'DEMO Маркет №2 — Київ, просп. Григоренка, 18',
        shopNumber: 'DM-02',
        city: 'Київ',
        region: 'Київська область',
        street: 'просп. Григоренка',
        houseNumber: '18',
        openTime: '08:00',
        closeTime: '22:00',
        isActive: true,
        hrModeration: false,
        hourlyRatesByCategoryName: {
            'Касир торговельного залу': '190.00',
            'Продавець продовольчих товарів': '180.00',
            'Комплектувальник товарів інтернет-замовлень': '200.00',
            'Приймальник товарів': '210.00',
            Вантажник: '200.00',
        },
    },
    {
        id: 'D3.3',
        name: 'DEMO Маркет №3 — Львів, просп. Свободи, 15',
        shopNumber: 'DM-03',
        city: 'Львів',
        region: 'Львівська область',
        street: 'просп. Свободи',
        houseNumber: '15',
        openTime: '08:00',
        closeTime: '21:00',
        isActive: true,
        hrModeration: false,
        hourlyRatesByCategoryName: {
            'Касир торговельного залу': '175.00',
            'Продавець продовольчих товарів': '165.00',
            'Комплектувальник товарів інтернет-замовлень': '185.00',
            'Приймальник товарів': '195.00',
            Вантажник: '185.00',
        },
    },
];

export const DEMO_CONTACTS: DemoContactSpec[] = [
    {
        id: 'D5.1',
        role: 'hr',
        storeId: 'D3.1',
        name: 'Олена Керуюча (Хрещатик)',
        email: 'demo.hr1@dospravy-demo.test',
        phone: '+380999635011',
        isPrimary: true,
    },
    {
        id: 'D5.2',
        role: 'hr',
        storeId: 'D3.2',
        name: 'Дмитро Керуючий (Позняки)',
        email: 'demo.hr2@dospravy-demo.test',
        phone: '+380999635012',
        isPrimary: true,
    },
    {
        id: 'D5.3',
        role: 'hr',
        storeId: 'D3.3',
        name: 'Наталія Керуюча (Львів)',
        email: 'demo.hr3@dospravy-demo.test',
        phone: '+380999635013',
        isPrimary: true,
    },
    {
        id: 'D5.4',
        role: 'supervisor',
        storeId: 'D3.1',
        name: 'Андрій Супервайзер (Хрещатик)',
        email: 'demo.sup1@dospravy-demo.test',
        phone: '+380999635014',
    },
];

export const DEMO_CONTRACTORS: DemoContractorSpec[] = [
    {
        id: 'D6.1',
        firstName: 'Максим',
        lastName: 'Коваленко',
        phone: '+380999635021',
        primaryStoreId: 'D3.1',
        categoryNames: ['Касир торговельного залу', 'Продавець продовольчих товарів'],
        demoNote: 'DEMO виконавець #1 — високий рейтинг, досвід касира.',
    },
    {
        id: 'D6.2',
        firstName: 'Анна',
        lastName: 'Шевченко',
        phone: '+380999635022',
        primaryStoreId: 'D3.1',
        categoryNames: ['Касир торговельного залу', 'Комплектувальник товарів інтернет-замовлень'],
        demoNote: 'DEMO виконавець #2 — універсальний касир/комплектувальник.',
    },
    {
        id: 'D6.3',
        firstName: 'Сергій',
        lastName: 'Бондаренко',
        phone: '+380999635023',
        primaryStoreId: 'D3.2',
        categoryNames: ['Вантажник', 'Приймальник товарів'],
        demoNote: 'DEMO виконавець #3 — склад та приймання товарів.',
    },
    {
        id: 'D6.4',
        firstName: 'Юлія',
        lastName: 'Мельник',
        phone: '+380999635024',
        primaryStoreId: 'D3.2',
        categoryNames: ['Продавець продовольчих товарів', 'Касир торговельного залу'],
        demoNote: 'DEMO виконавець #4 — торговий зал.',
    },
    {
        id: 'D6.5',
        firstName: 'Віктор',
        lastName: 'Ткаченко',
        phone: '+380999635025',
        primaryStoreId: 'D3.3',
        categoryNames: ['Комплектувальник товарів інтернет-замовлень', 'Вантажник'],
        demoNote: 'DEMO виконавець #5 — Львів, склад.',
    },
    {
        id: 'D6.6',
        firstName: 'Катерина',
        lastName: 'Мороз',
        phone: '+380999635026',
        primaryStoreId: 'D3.3',
        categoryNames: ['Касир торговельного залу', 'Продавець продовольчих товарів'],
        demoNote: 'DEMO виконавець #6 — Львів, торговий зал.',
    },
];
