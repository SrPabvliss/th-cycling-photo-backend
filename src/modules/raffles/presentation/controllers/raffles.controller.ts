import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common'
import { CommandBus, QueryBus } from '@nestjs/cqrs'
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger'
import type { PaginatedResult } from '@shared/application'
import { CurrentUser, type ICurrentUser } from '@shared/auth'
import { RequirePermission } from '@shared/authorization/presentation/decorators/require-permission.decorator'
import { SuccessMessage } from '@shared/http/decorators/success-message.decorator'
import { AddPrizeNoteCommand } from '../../application/commands/add-prize-note/add-prize-note.command'
import { AddPrizeNoteDto } from '../../application/commands/add-prize-note/add-prize-note.dto'
import { CloseRaffleCommand } from '../../application/commands/close-raffle/close-raffle.command'
import { CreateRaffleCommand } from '../../application/commands/create-raffle/create-raffle.command'
import { CreateRaffleDto } from '../../application/commands/create-raffle/create-raffle.dto'
import { DeleteRaffleCommand } from '../../application/commands/delete-raffle/delete-raffle.command'
import { GeneratePrizePhotoUrlCommand } from '../../application/commands/generate-prize-photo-url/generate-prize-photo-url.command'
import { GeneratePrizePhotoUrlDto } from '../../application/commands/generate-prize-photo-url/generate-prize-photo-url.dto'
import { RecordRemoteHeartbeatCommand } from '../../application/commands/record-remote-heartbeat/record-remote-heartbeat.command'
import { ReleaseRaffleRoundCommand } from '../../application/commands/release-raffle-round/release-raffle-round.command'
import { ResetRehearsalCommand } from '../../application/commands/reset-rehearsal/reset-rehearsal.command'
import { ResetRehearsalDto } from '../../application/commands/reset-rehearsal/reset-rehearsal.dto'
import { RespondRaffleRoundCommand } from '../../application/commands/respond-raffle-round/respond-raffle-round.command'
import { SpinRaffleCommand } from '../../application/commands/spin-raffle/spin-raffle.command'
import { SpinRaffleDto } from '../../application/commands/spin-raffle/spin-raffle.dto'
import { UpdateLiveStageCommand } from '../../application/commands/update-live-stage/update-live-stage.command'
import { UpdateLiveStageDto } from '../../application/commands/update-live-stage/update-live-stage.dto'
import { UpdatePrizeStatusCommand } from '../../application/commands/update-prize-status/update-prize-status.command'
import { UpdatePrizeStatusDto } from '../../application/commands/update-prize-status/update-prize-status.dto'
import { UpdateRaffleCommand } from '../../application/commands/update-raffle/update-raffle.command'
import { UpdateRaffleDto } from '../../application/commands/update-raffle/update-raffle.dto'
import { VoidRaffleRoundCommand } from '../../application/commands/void-raffle-round/void-raffle-round.command'
import { VoidRaffleRoundDto } from '../../application/commands/void-raffle-round/void-raffle-round.dto'
import type { PrizePhotoUploadProjection } from '../../application/projections/prize-photo-upload.projection'
import type { RaffleDetailProjection } from '../../application/projections/raffle-detail.projection'
import type { RaffleListItemProjection } from '../../application/projections/raffle-list-item.projection'
import type { RaffleLiveProjection } from '../../application/projections/raffle-live.projection'
import type { RaffleParticipantProjection } from '../../application/projections/raffle-participant.projection'
import type { RafflePreviewProjection } from '../../application/projections/raffle-preview.projection'
import type { RaffleRecordProjection } from '../../application/projections/raffle-record.projection'
import type {
  LiveStageProjection,
  ReleaseRoundResultProjection,
  ResetRehearsalResultProjection,
  RespondRoundResultProjection,
  SpinResultProjection,
  VoidRoundResultProjection,
} from '../../application/projections/raffle-round.projection'
import type {
  RafflePrizeNoteProjection,
  RafflePrizeStatusProjection,
  RaffleWinnerProjection,
} from '../../application/projections/raffle-winner.projection'
import { GetRaffleDetailQuery } from '../../application/queries/get-raffle-detail/get-raffle-detail.query'
import { GetRaffleLiveDto } from '../../application/queries/get-raffle-live/get-raffle-live.dto'
import { GetRaffleLiveQuery } from '../../application/queries/get-raffle-live/get-raffle-live.query'
import { GetRaffleParticipantsDto } from '../../application/queries/get-raffle-participants/get-raffle-participants.dto'
import { GetRaffleParticipantsQuery } from '../../application/queries/get-raffle-participants/get-raffle-participants.query'
import { GetRaffleRecordQuery } from '../../application/queries/get-raffle-record/get-raffle-record.query'
import { GetRaffleWinnersQuery } from '../../application/queries/get-raffle-winners/get-raffle-winners.query'
import { GetRafflesListQuery } from '../../application/queries/get-raffles-list/get-raffles-list.query'
import { PreviewRaffleTicketsDto } from '../../application/queries/preview-raffle-tickets/preview-raffle-tickets.dto'
import { PreviewRaffleTicketsQuery } from '../../application/queries/preview-raffle-tickets/preview-raffle-tickets.query'
import type { RaffleInput } from '../../application/services/raffle-input.service'

const DEFAULT_PARTICIPANTS_LIMIT = 20

const toRaffleInput = (dto: CreateRaffleDto): RaffleInput => ({
  name: dto.name,
  scheduledAt: new Date(dto.scheduledAt),
  paidFrom: dto.paidFrom,
  paidTo: dto.paidTo,
  allEvents: dto.allEvents,
  eventIds: dto.eventIds ?? [],
  includeGifted: dto.includeGifted,
  ticketMode: dto.ticketMode,
  response: {
    window: dto.responseWindow,
    minutes: dto.responseMinutes,
    alternatesPerPrize: dto.alternatesPerPrize,
  },
  prizes: dto.prizes.map((p) => ({ id: p.id, name: p.name, photoKey: p.photoKey })),
})

@ApiTags('Raffles')
@ApiBearerAuth()
@Controller('raffles')
export class RafflesController {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
  ) {}

  @Get()
  @RequirePermission('raffle.read')
  @SuccessMessage('success.LIST')
  @ApiOperation({ summary: 'List raffles, most recent show first' })
  async list(): Promise<RaffleListItemProjection[]> {
    return this.queryBus.execute(new GetRafflesListQuery())
  }

  // No success message on preview and presign: the client calls them while filling the form.
  @Post('preview')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('raffle.manage')
  @ApiOperation({ summary: 'Tickets and people of each ticket mode for the given criteria' })
  async preview(@Body() dto: PreviewRaffleTicketsDto): Promise<RafflePreviewProjection> {
    return this.queryBus.execute(
      new PreviewRaffleTicketsQuery({
        paidFrom: dto.paidFrom,
        paidTo: dto.paidTo,
        allEvents: dto.allEvents,
        eventIds: dto.eventIds ?? [],
        includeGifted: dto.includeGifted,
      }),
    )
  }

  @Post('prize-photos/presigned-url')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('raffle.manage')
  @ApiOperation({ summary: 'Upload URL for a prize photo' })
  async prizePhotoUrl(@Body() dto: GeneratePrizePhotoUrlDto): Promise<PrizePhotoUploadProjection> {
    return this.commandBus.execute(new GeneratePrizePhotoUrlCommand(dto.fileName, dto.contentType))
  }

  @Post()
  @RequirePermission('raffle.manage')
  @SuccessMessage('success.CREATED', { entity: 'entities.raffle' })
  @ApiOperation({ summary: 'Create a raffle with its prizes' })
  async create(
    @Body() dto: CreateRaffleDto,
    @CurrentUser() user: ICurrentUser,
  ): Promise<{ id: string }> {
    return this.commandBus.execute(new CreateRaffleCommand(toRaffleInput(dto), user.userId))
  }

  @Get(':id')
  @RequirePermission('raffle.read')
  @SuccessMessage('success.FETCHED', { entity: 'entities.raffle' })
  @ApiOperation({ summary: 'Raffle detail with its live ticket counts' })
  async detail(@Param('id', ParseUUIDPipe) id: string): Promise<RaffleDetailProjection> {
    return this.queryBus.execute(new GetRaffleDetailQuery(id))
  }

  @Get(':id/participants')
  @RequirePermission('raffle.read')
  @SuccessMessage('success.LIST')
  @ApiOperation({ summary: 'One row per person with their ticket numbers and contact' })
  async participants(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() dto: GetRaffleParticipantsDto,
  ): Promise<PaginatedResult<RaffleParticipantProjection>> {
    return this.queryBus.execute(
      new GetRaffleParticipantsQuery(
        id,
        dto.page ?? 1,
        dto.limit ?? DEFAULT_PARTICIPANTS_LIMIT,
        dto.search,
        dto.minTickets,
        dto.maxTickets,
      ),
    )
  }

  @Patch(':id')
  @RequirePermission('raffle.manage')
  @SuccessMessage('success.UPDATED', { entity: 'entities.raffle' })
  @ApiOperation({ summary: 'Replace the raffle data, events and prizes (until frozen)' })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRaffleDto,
  ): Promise<{ id: string }> {
    return this.commandBus.execute(new UpdateRaffleCommand(id, toRaffleInput(dto)))
  }

  @Delete(':id')
  @RequirePermission('raffle.manage')
  @SuccessMessage('success.DELETED', { entity: 'entities.raffle' })
  @ApiOperation({ summary: 'Delete a raffle that never went live' })
  async remove(@Param('id', ParseUUIDPipe) id: string): Promise<{ id: string }> {
    return this.commandBus.execute(new DeleteRaffleCommand(id))
  }

  // ─── Live (TIT-125, TIT-130): no success message, the client shows no toast while on air ───

  @Get(':id/live')
  @RequirePermission('raffle.manage')
  @ApiOperation({ summary: 'Live screen: stage, prizes with winners, wheel pool and rounds' })
  async live(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() dto: GetRaffleLiveDto,
  ): Promise<RaffleLiveProjection> {
    return this.queryBus.execute(new GetRaffleLiveQuery(id, dto.mode))
  }

  @Patch(':id/stage')
  @RequirePermission('raffle.manage')
  @ApiOperation({ summary: 'Change what the live screen shows (mode, prize, kind, result)' })
  async stage(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateLiveStageDto,
  ): Promise<LiveStageProjection> {
    return this.commandBus.execute(
      new UpdateLiveStageCommand(id, {
        mode: dto.mode,
        prizeId: dto.prizeId,
        kind: dto.kind,
        showWinners: dto.showWinners,
        clearResult: dto.clearResult,
        expectedResultRoundId: dto.expectedResultRoundId,
      }),
    )
  }

  @Post(':id/rounds')
  @RequirePermission('raffle.manage')
  @ApiOperation({ summary: 'Spin the wheel on the server; the first live spin freezes the list' })
  async spin(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SpinRaffleDto,
    @CurrentUser() user: ICurrentUser,
  ): Promise<SpinResultProjection> {
    return this.commandBus.execute(
      new SpinRaffleCommand(id, dto.mode, dto.kind, dto.prizeId, user.userId),
    )
  }

  @Delete(':id/rounds')
  @RequirePermission('raffle.manage')
  @ApiOperation({ summary: 'Reset the rehearsal: delete its rounds' })
  async resetRehearsal(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() _dto: ResetRehearsalDto,
  ): Promise<ResetRehearsalResultProjection> {
    return this.commandBus.execute(new ResetRehearsalCommand(id))
  }

  @Post(':id/rounds/:roundId/void')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('raffle.manage')
  @ApiOperation({ summary: 'Void a round: its ticket goes back on the wheel' })
  async voidRound(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('roundId', ParseUUIDPipe) roundId: string,
    @Body() dto: VoidRaffleRoundDto,
    @CurrentUser() user: ICurrentUser,
  ): Promise<VoidRoundResultProjection> {
    return this.commandBus.execute(
      new VoidRaffleRoundCommand(id, roundId, dto.reason, dto.note ?? null, user.userId),
    )
  }

  // «Respondió» and the release are operator actions: the clock never acts alone. Both stay open
  // after closing (follow-up); the release on air refuses a closed raffle itself.
  @Post(':id/rounds/:roundId/respond')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('raffle.manage')
  @ApiOperation({ summary: 'The holder of a prize replied (before or after the deadline)' })
  async respondRound(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('roundId', ParseUUIDPipe) roundId: string,
    @CurrentUser() user: ICurrentUser,
  ): Promise<RespondRoundResultProjection> {
    return this.commandBus.execute(new RespondRaffleRoundCommand(id, roundId, user.userId))
  }

  @Post(':id/rounds/:roundId/release')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('raffle.manage')
  @ApiOperation({
    summary:
      'The holder did not reply: re-spin the prize (during_live) or pass it to the next alternate',
  })
  async releaseRound(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('roundId', ParseUUIDPipe) roundId: string,
    @CurrentUser() user: ICurrentUser,
  ): Promise<ReleaseRoundResultProjection> {
    return this.commandBus.execute(new ReleaseRaffleRoundCommand(id, roundId, user.userId))
  }

  @Post(':id/remote/heartbeat')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('raffle.manage')
  @ApiOperation({ summary: 'Heartbeat of the remote control (every 5 s)' })
  async heartbeat(@Param('id', ParseUUIDPipe) id: string): Promise<{ seenAt: Date }> {
    return this.commandBus.execute(new RecordRemoteHeartbeatCommand(id))
  }

  // ─── After the show (TIT-126) ───────────────────────────────────────────

  @Get(':id/winners')
  @RequirePermission('raffle.read')
  @SuccessMessage('success.LIST')
  @ApiOperation({ summary: 'One row per prize with its live winner, contact and follow-up' })
  async winners(@Param('id', ParseUUIDPipe) id: string): Promise<RaffleWinnerProjection[]> {
    return this.queryBus.execute(new GetRaffleWinnersQuery(id))
  }

  @Patch(':id/prizes/:prizeId/status')
  @RequirePermission('raffle.manage')
  @SuccessMessage('success.UPDATED', { entity: 'entities.raffle_prize' })
  @ApiOperation({ summary: 'Change the delivery status of a won prize' })
  async prizeStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('prizeId', ParseUUIDPipe) prizeId: string,
    @Body() dto: UpdatePrizeStatusDto,
    @CurrentUser() user: ICurrentUser,
  ): Promise<RafflePrizeStatusProjection> {
    return this.commandBus.execute(
      new UpdatePrizeStatusCommand(id, prizeId, dto.status, user.userId),
    )
  }

  @Post(':id/prizes/:prizeId/notes')
  @RequirePermission('raffle.manage')
  @SuccessMessage('success.CREATED', { entity: 'entities.raffle_prize_note' })
  @ApiOperation({ summary: 'Add a follow-up note to a prize' })
  async addPrizeNote(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('prizeId', ParseUUIDPipe) prizeId: string,
    @Body() dto: AddPrizeNoteDto,
    @CurrentUser() user: ICurrentUser,
  ): Promise<RafflePrizeNoteProjection> {
    return this.commandBus.execute(new AddPrizeNoteCommand(id, prizeId, dto.text, user.userId))
  }

  @Post(':id/close')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('raffle.manage')
  @ApiOperation({ summary: 'Close for good: deletes rehearsal rounds and blocks the wheel' })
  async close(@Param('id', ParseUUIDPipe) id: string): Promise<{ closedAt: Date }> {
    return this.commandBus.execute(new CloseRaffleCommand(id))
  }

  @Get(':id/record')
  @RequirePermission('raffle.read')
  @SuccessMessage('success.FETCHED', { entity: 'entities.raffle' })
  @ApiOperation({ summary: 'Data of the printable record' })
  async record(@Param('id', ParseUUIDPipe) id: string): Promise<RaffleRecordProjection> {
    return this.queryBus.execute(new GetRaffleRecordQuery(id))
  }
}
