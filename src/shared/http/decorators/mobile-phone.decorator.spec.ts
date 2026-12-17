import { toMobilePhone } from './mobile-phone.decorator'

describe('toMobilePhone', () => {
  it.each([
    ['Ecuador', '+593991234567', '+593991234567'],
    ['Ecuador, written with its spaces', '+593 99 123 4567', '+593991234567'],
    ['Ecuador, with the local zero kept', '+5930991234567', '+593991234567'],
    ['Colombia', '+573001234567', '+573001234567'],
    ['Peru', '+51912345678', '+51912345678'],
    ['Bolivia', '+59171234567', '+59171234567'],
    ['Chile', '+56961234567', '+56961234567'],
    ['Argentina', '+5491123456789', '+5491123456789'],
    ['Venezuela', '+584121234567', '+584121234567'],
    ['Mexico', '+525512345678', '+525512345678'],
    ['United States', '+12025550123', '+12025550123'],
    ['Spain', '+34612345678', '+34612345678'],
  ])('accepts a mobile number of %s', (_, written, kept) => {
    expect(toMobilePhone(written)).toBe(kept)
  })

  it.each([
    ['an Ecuadorian mobile one digit short', '+59399123456'],
    ['a Peruvian mobile one digit short', '+5191234567'],
    ['a Colombian mobile one digit short', '+57300123456'],
    ['an Ecuadorian fixed line', '+59322345678'],
    ['a Spanish fixed line', '+34912345678'],
    ['a United States number with an area code that does not exist', '+10925550123'],
    ['a number without its country code', '0991234567'],
    ['a number with letters', '+59399abc4567'],
    ['a number followed by letters', '+593991234567abc'],
    ['a number with an extension', '+593 99 123 4567 ext 5'],
    ['a country code alone', '+593'],
    ['an empty string', ''],
    ['something that is not a string', 593991234567],
  ])('refuses %s', (_, written) => {
    expect(toMobilePhone(written)).toBeNull()
  })
})
