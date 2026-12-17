import { AppException } from '@shared/domain'
import { BillingIdType, type BillingIdTypeValue } from '../value-objects/billing-id-type.vo'

const ID_NUMBER_PATTERNS: Record<BillingIdTypeValue, RegExp> = {
  [BillingIdType.NATIONAL_ID]: /^\d{10}$/,
  [BillingIdType.RUC]: /^\d{13}$/,
  [BillingIdType.PASSPORT]: /^[A-Z0-9]{1,20}$/,
  [BillingIdType.FOREIGN_ID]: /^(?=.*[A-Z0-9])[A-Z0-9.-]{1,20}$/,
}

const MAX_TEXT_LENGTH = 300
const LINE_BREAK = /[\r\n]/

export interface BuyerBillingInput {
  idType: BillingIdTypeValue
  idNumber: string
  legalName: string
  email: string
  address: string | null
}

export class BillingAccount {
  private constructor(
    public readonly id: string,
    public readonly userId: string,
    public idType: BillingIdTypeValue,
    public idNumber: string,
    public legalName: string,
    public email: string,
    public address: string | null,
    public isDefault: boolean,
    public readonly createdAt: Date,
    public deletedAt: Date | null,
  ) {}

  static create(data: {
    userId: string
    idType: BillingIdTypeValue
    idNumber: string
    legalName: string
    email: string
    address: string | null
    isDefault: boolean
  }): BillingAccount {
    const buyer = BillingAccount.normalizeBuyer(data)
    return new BillingAccount(
      crypto.randomUUID(),
      data.userId,
      buyer.idType,
      buyer.idNumber,
      buyer.legalName,
      buyer.email,
      buyer.address,
      data.isDefault,
      new Date(),
      null,
    )
  }

  static normalizeBuyer(input: BuyerBillingInput): BuyerBillingInput {
    return {
      idType: input.idType,
      idNumber: BillingAccount.normalizeIdNumber(input.idType, input.idNumber),
      legalName: BillingAccount.normalizeLegalName(input.legalName),
      email: input.email.trim().toLowerCase(),
      address: BillingAccount.normalizeAddress(input.address),
    }
  }

  static fromPersistence(data: {
    id: string
    userId: string
    idType: BillingIdTypeValue
    idNumber: string
    legalName: string
    email: string
    address: string | null
    isDefault: boolean
    createdAt: Date
    deletedAt: Date | null
  }): BillingAccount {
    return new BillingAccount(
      data.id,
      data.userId,
      data.idType,
      data.idNumber,
      data.legalName,
      data.email,
      data.address,
      data.isDefault,
      data.createdAt,
      data.deletedAt,
    )
  }

  /**
   * Applies the given changes over the current data. A field left out keeps its value and
   * `address: null` clears the address. Nothing is changed when the result would be malformed.
   */
  update(changes: Partial<BuyerBillingInput>): { identificationChanged: boolean } {
    const next = BillingAccount.normalizeBuyer({
      idType: changes.idType ?? this.idType,
      idNumber: changes.idNumber ?? this.idNumber,
      legalName: changes.legalName ?? this.legalName,
      email: changes.email ?? this.email,
      address: changes.address === undefined ? this.address : changes.address,
    })
    const identificationChanged = next.idType !== this.idType || next.idNumber !== this.idNumber

    this.idType = next.idType
    this.idNumber = next.idNumber
    this.legalName = next.legalName
    this.email = next.email
    this.address = next.address

    return { identificationChanged }
  }

  markDeleted(): void {
    this.deletedAt = new Date()
    this.isDefault = false
  }

  private static normalizeIdNumber(idType: BillingIdTypeValue, raw: string): string {
    const value =
      idType === BillingIdType.PASSPORT
        ? raw.replace(/[\s-]/g, '').toUpperCase()
        : idType === BillingIdType.FOREIGN_ID
          ? raw.replace(/\s/g, '').toUpperCase()
          : raw.trim()
    if (!ID_NUMBER_PATTERNS[idType].test(value)) {
      throw AppException.businessRule('billing.identification_malformed')
    }
    return value
  }

  private static normalizeLegalName(raw: string): string {
    const value = raw.trim()
    if (value.length === 0 || value.length > MAX_TEXT_LENGTH || LINE_BREAK.test(value)) {
      throw AppException.businessRule('billing.legal_name_invalid')
    }
    return value
  }

  private static normalizeAddress(raw: string | null): string | null {
    const value = raw?.trim() ?? ''
    if (value.length === 0) return null
    if (value.length > MAX_TEXT_LENGTH || LINE_BREAK.test(value)) {
      throw AppException.businessRule('billing.address_invalid')
    }
    return value
  }
}
