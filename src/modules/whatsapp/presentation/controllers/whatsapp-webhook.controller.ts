import {
  Controller,
  ForbiddenException,
  Get,
  Headers,
  HttpCode,
  Post,
  Query,
  type RawBodyRequest,
  Req,
  Res,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { CommandBus } from '@nestjs/cqrs'
import { ApiExcludeController } from '@nestjs/swagger'
import { Public } from '@shared/auth'
import type { Request, Response } from 'express'
import { RecordWebhookCommand } from '../../application/commands/record-webhook/record-webhook.command'
import { isSignedByMeta, sameSecret } from '../../domain/webhook-signature'

/** Called by Meta, never by a person: public routes whose lock is the token and the signature. */
@ApiExcludeController()
@Controller('whatsapp/webhook')
export class WhatsappWebhookController {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly config: ConfigService,
  ) {}

  /** Meta checks the address once, and expects its challenge back as plain text, with no envelope. */
  @Public()
  @Get()
  verify(
    @Query('hub.mode') mode: unknown,
    @Query('hub.verify_token') token: unknown,
    @Query('hub.challenge') challenge: unknown,
    @Res() res: Response,
  ): void {
    const expected = this.config.get<string>('whatsapp.webhookVerifyToken', '')
    const isValid =
      mode === 'subscribe' &&
      typeof token === 'string' &&
      typeof challenge === 'string' &&
      expected !== '' &&
      sameSecret(token, expected)
    if (!isValid) throw new ForbiddenException()
    res.type('text/plain').send(challenge)
  }

  @Public()
  @Post()
  @HttpCode(200)
  async receive(
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-hub-signature-256') signature: string | undefined,
  ): Promise<void> {
    const appSecret = this.config.get<string>('whatsapp.appSecret', '')
    if (!isSignedByMeta(req.rawBody, signature, appSecret)) throw new ForbiddenException()
    await this.commandBus.execute(new RecordWebhookCommand(req.body))
  }
}
