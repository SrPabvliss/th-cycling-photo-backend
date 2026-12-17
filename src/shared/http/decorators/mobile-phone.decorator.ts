import { Transform } from 'class-transformer'
import {
  registerDecorator,
  type ValidationArguments,
  type ValidationOptions,
} from 'class-validator'
import { parsePhoneNumberFromString } from 'libphonenumber-js/max'

const MOBILE_TYPES = new Set(['MOBILE', 'FIXED_LINE_OR_MOBILE'])
const WRITTEN_NUMBER = /^\+[\d\s().-]+$/

/**
 * The E.164 form of a number a person can be written to on WhatsApp, or null when it is not one:
 * a real number of its country (digits checked, not only the length) that is a mobile line, or
 * of a country where mobile and fixed lines share their ranges. A number without its country
 * code is never guessed, and nothing but digits and their usual separators is read.
 */
export function toMobilePhone(value: unknown): string | null {
  if (typeof value !== 'string' || !WRITTEN_NUMBER.test(value.trim())) return null
  const phone = parsePhoneNumberFromString(value)
  if (!phone?.isValid()) return null
  return MOBILE_TYPES.has(phone.getType() ?? '') ? phone.number : null
}

/** Rewrites a valid mobile number as E.164; anything else is left for the validator to refuse. */
export const NormalizeMobilePhone = () =>
  Transform(({ value }: { value: unknown }) => toMobilePhone(value) ?? value)

export function IsMobilePhone(options?: ValidationOptions): PropertyDecorator {
  return (target: object, propertyName: string | symbol) => {
    registerDecorator({
      name: 'isMobilePhone',
      target: target.constructor,
      propertyName: propertyName as string,
      options,
      validator: {
        validate: (value: unknown) => toMobilePhone(value) !== null,
        defaultMessage: (args: ValidationArguments) =>
          `${args.property} must be a valid mobile number with its country code`,
      },
    })
  }
}
