// Synthetic values; no production domain, inbox, counter, or legal entity is used in QA.
export const qaSite = 'https://qa-yapono.example.test';
export const qaVersion = '2026-12-01';
export const qaPublication = {
  SITE_URL: qaSite,
  LEGAL_ENTITY_NAME: 'ООО «Демонстрационные реквизиты»', LEGAL_INN: '9900000000',
  LEGAL_OGRN: '9900000000000', LEGAL_OGRNIP: '', LEGAL_ADDRESS: 'Тестовый адрес, 0',
  LEGAL_EMAIL: 'qa@example.test', LEGAL_DATA_HANDLING: 'Вымышленные данные локального теста.',
  LEGAL_RETENTION: 'Только на время теста.',
  LEGAL_DOC_VERSION: qaVersion, LEGAL_APPROVED: '1', LEGAL_ANALYTICS_APPROVED: '1',
  YANDEX_METRIKA_ID: '900000001',
};
export const qaDraftPublication = Object.fromEntries(Object.keys(qaPublication).map((key) => [key, '']));
export const qaOrder = {
  items: [{ dishId: 'pz-sorrento', qty: 1, tier: '50' }],
  zoneId: 'vostok', persons: 2, customerName: 'QA API', phone: '+70000000000',
  address: 'Тест, 0', payment: 'Наличными', consent152fz: true, acceptOffer: true, legalVersion: qaVersion, honeypot: '',
};
