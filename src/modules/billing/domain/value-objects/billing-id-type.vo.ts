export const BillingIdType = {
  RUC: 'ruc',
  NATIONAL_ID: 'national_id',
  PASSPORT: 'passport',
  FOREIGN_ID: 'foreign_id',
} as const

export type BillingIdTypeValue = (typeof BillingIdType)[keyof typeof BillingIdType]
