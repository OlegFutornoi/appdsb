import type {
    ExternalOrderAddressItem,
    ExternalOrderAddressesPage,
} from '@shared/api/ds/schemas/orderAddresses.schema.js';

export const ADDRESS_TAB_LABELS = {
    ENTER_NEW: 'Ввести нову',
    SELECT_SAVED: 'Обрати збережену',
    UPLOAD_LIST: 'Завантажити список',
} as const;

export const ORDER_COUNT_EMPTY_PAGE = {
    count: 0,
    next: null,
    previous: null,
    results: [],
};

export function makeOrderCountPage(count: number): {
    count: number;
    next: null;
    previous: null;
    results: never[];
} {
    return {
        count,
        next: null,
        previous: null,
        results: [],
    };
}

export const SAMPLE_ADDRESS_KYIV: ExternalOrderAddressItem = {
    id: '11111111-1111-4111-8111-111111111101',
    name: 'Склад Київ QA',
    country: 'Україна',
    region: 'Київська область',
    city: 'Київ',
    street: 'Хрещатик',
    house_number: '10',
    latitude: '50.450100',
    longitude: '30.523400',
};

export const SAMPLE_ADDRESS_LVIV: ExternalOrderAddressItem = {
    id: '11111111-1111-4111-8111-111111111102',
    name: 'Склад Львів QA',
    country: 'Україна',
    region: 'Львівська область',
    city: 'Львів',
    street: 'Городоцька',
    house_number: '25',
    latitude: '49.839700',
    longitude: '24.029700',
};

export interface OrderAddressDatasetMock {
    id: 'D2' | 'D3' | 'D4' | 'D5' | 'D6-empty-count-mismatch';
    allActiveCount: number;
    myActiveCount: number;
    archiveCount: number;
    addressesPage: ExternalOrderAddressesPage;
}

export const ORDER_ADDRESS_DATASETS: Record<OrderAddressDatasetMock['id'], OrderAddressDatasetMock> = {
    D2: {
        id: 'D2',
        allActiveCount: 0,
        myActiveCount: 0,
        archiveCount: 0,
        addressesPage: { count: 0, next: null, previous: null, results: [] },
    },
    D3: {
        id: 'D3',
        allActiveCount: 2,
        myActiveCount: 1,
        archiveCount: 1,
        addressesPage: {
            count: 2,
            next: null,
            previous: null,
            results: [SAMPLE_ADDRESS_KYIV, SAMPLE_ADDRESS_LVIV],
        },
    },
    D4: {
        id: 'D4',
        allActiveCount: 0,
        myActiveCount: 0,
        archiveCount: 3,
        addressesPage: { count: 0, next: null, previous: null, results: [] },
    },
    D5: {
        id: 'D5',
        allActiveCount: 0,
        myActiveCount: 0,
        archiveCount: 0,
        addressesPage: {
            count: 1,
            next: null,
            previous: null,
            results: [SAMPLE_ADDRESS_KYIV],
        },
    },
    'D6-empty-count-mismatch': {
        id: 'D6-empty-count-mismatch',
        allActiveCount: 0,
        myActiveCount: 0,
        archiveCount: 0,
        addressesPage: {
            count: 1,
            next: null,
            previous: null,
            results: [],
        },
    },
};
