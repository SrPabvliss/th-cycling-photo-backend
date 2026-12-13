export class MyRecapVideoProjection {
  /** Signed link of the video the player shows (starts at the downhill shot) */
  play: string
  /** Signed link of the whole video, the one that is shared */
  share: string
}

export class MyRecapCardProjection {
  /** Signed link of the card image (1080x1920) */
  url: string
  /** Alternative text of the card */
  alt: string
  /** What the card is */
  kind: 'revista' | 'pasaporte' | 'afiche' | 'mosaico'
}

export class MyRecapProjection {
  /** Titan TV year of the recap */
  year: number
  /** `con`: built from the person's purchases. `sin`: the version for a person with no purchases */
  kind: 'con' | 'sin'
  /** First name shown in the recap */
  name: string
  video: MyRecapVideoProjection
  /** Cards to share, in the order they are shown */
  cards: MyRecapCardProjection[]
  /** Signed links of the cards the invitation fans out */
  fan: string[]
  /** When the signed links stop working (ISO 8601) */
  expiresAt: string
}
