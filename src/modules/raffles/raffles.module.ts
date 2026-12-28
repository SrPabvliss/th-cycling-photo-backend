import { randomInt } from 'node:crypto'
import { Module } from '@nestjs/common'
import { CqrsModule } from '@nestjs/cqrs'
import { CloudflareModule } from '@shared/cloudflare/cloudflare.module'
import { AddPrizeNoteHandler } from './application/commands/add-prize-note/add-prize-note.handler'
import { CloseRaffleHandler } from './application/commands/close-raffle/close-raffle.handler'
import { CreateRaffleHandler } from './application/commands/create-raffle/create-raffle.handler'
import { DeleteRaffleHandler } from './application/commands/delete-raffle/delete-raffle.handler'
import { GeneratePrizePhotoUrlHandler } from './application/commands/generate-prize-photo-url/generate-prize-photo-url.handler'
import { RecordRemoteHeartbeatHandler } from './application/commands/record-remote-heartbeat/record-remote-heartbeat.handler'
import { ReleaseRaffleRoundHandler } from './application/commands/release-raffle-round/release-raffle-round.handler'
import { ResetRehearsalHandler } from './application/commands/reset-rehearsal/reset-rehearsal.handler'
import { RespondRaffleRoundHandler } from './application/commands/respond-raffle-round/respond-raffle-round.handler'
import { SpinRaffleHandler } from './application/commands/spin-raffle/spin-raffle.handler'
import { UpdateLiveStageHandler } from './application/commands/update-live-stage/update-live-stage.handler'
import { UpdatePrizeStatusHandler } from './application/commands/update-prize-status/update-prize-status.handler'
import { UpdateRaffleHandler } from './application/commands/update-raffle/update-raffle.handler'
import { VoidRaffleRoundHandler } from './application/commands/void-raffle-round/void-raffle-round.handler'
import { GetRaffleDetailHandler } from './application/queries/get-raffle-detail/get-raffle-detail.handler'
import { GetRaffleLiveHandler } from './application/queries/get-raffle-live/get-raffle-live.handler'
import { GetRaffleParticipantsHandler } from './application/queries/get-raffle-participants/get-raffle-participants.handler'
import { GetRaffleRecordHandler } from './application/queries/get-raffle-record/get-raffle-record.handler'
import { GetRaffleWinnersHandler } from './application/queries/get-raffle-winners/get-raffle-winners.handler'
import { GetRafflesListHandler } from './application/queries/get-raffles-list/get-raffles-list.handler'
import { PreviewRaffleTicketsHandler } from './application/queries/preview-raffle-tickets/preview-raffle-tickets.handler'
import { RaffleInputService } from './application/services/raffle-input.service'
import { RafflePrizePhotoUrls } from './application/services/raffle-prize-photo-urls.service'
import { RaffleTicketsService } from './application/services/raffle-tickets.service'
import { RAFFLE_ORDERS_READER } from './domain/ports/raffle-orders-reader.port'
import { RAFFLE_REPOSITORY } from './domain/ports/raffle-repository.port'
import { RANDOM_INT, type RandomInt } from './domain/ports/random-int.port'
import { RaffleRepository } from './infrastructure/repositories/raffle.repository'
import { RaffleOrderReadRepository } from './infrastructure/repositories/raffle-order-read.repository'
import { RafflesController } from './presentation/controllers/raffles.controller'

const handlers = [
  PreviewRaffleTicketsHandler,
  GetRafflesListHandler,
  GetRaffleDetailHandler,
  GetRaffleParticipantsHandler,
  CreateRaffleHandler,
  UpdateRaffleHandler,
  DeleteRaffleHandler,
  GeneratePrizePhotoUrlHandler,
  GetRaffleLiveHandler,
  UpdateLiveStageHandler,
  ResetRehearsalHandler,
  SpinRaffleHandler,
  VoidRaffleRoundHandler,
  RespondRaffleRoundHandler,
  ReleaseRaffleRoundHandler,
  RecordRemoteHeartbeatHandler,
  GetRaffleWinnersHandler,
  UpdatePrizeStatusHandler,
  AddPrizeNoteHandler,
  CloseRaffleHandler,
  GetRaffleRecordHandler,
]

const cryptoRandomInt: RandomInt = (max) => randomInt(max)

@Module({
  imports: [CqrsModule, CloudflareModule],
  controllers: [RafflesController],
  providers: [
    ...handlers,
    RaffleTicketsService,
    RaffleInputService,
    RafflePrizePhotoUrls,
    { provide: RAFFLE_REPOSITORY, useClass: RaffleRepository },
    { provide: RAFFLE_ORDERS_READER, useClass: RaffleOrderReadRepository },
    { provide: RANDOM_INT, useValue: cryptoRandomInt },
  ],
})
export class RafflesModule {}
