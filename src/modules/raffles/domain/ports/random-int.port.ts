/** `(max) => integer in [0, max)`. Production binds `crypto.randomInt`; tests pin the pick. */
export type RandomInt = (max: number) => number

export const RANDOM_INT = Symbol('RANDOM_INT')
