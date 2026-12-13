export class MarkRemovalNoticeSeenCommand {
  constructor(
    public readonly eventId: string,
    public readonly userId: string | null,
    public readonly sessionId: string | null,
  ) {}
}
