export class RequestPasswordResetCommand {
  constructor(
    public readonly email: string,
    public readonly ipAddress: string | null,
    public readonly userAgent: string | null,
    /** Path of the web front the person was going to; the link in the email brings it back. */
    public readonly redirect: string | null = null,
  ) {}
}
