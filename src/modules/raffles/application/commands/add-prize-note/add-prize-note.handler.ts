import { Inject } from '@nestjs/common'
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs'
import { AppException } from '@shared/domain'
import {
  type IRaffleRepository,
  RAFFLE_REPOSITORY,
} from '../../../domain/ports/raffle-repository.port'
import {
  type RafflePrizeNoteProjection,
  toNoteProjection,
} from '../../projections/raffle-winner.projection'
import { AddPrizeNoteCommand } from './add-prize-note.command'

/** A free follow-up note; open after closing too (spec 6.4b). */
@CommandHandler(AddPrizeNoteCommand)
export class AddPrizeNoteHandler implements ICommandHandler<AddPrizeNoteCommand> {
  constructor(@Inject(RAFFLE_REPOSITORY) private readonly raffleRepo: IRaffleRepository) {}

  async execute(command: AddPrizeNoteCommand): Promise<RafflePrizeNoteProjection> {
    const raffle = await this.raffleRepo.findById(command.raffleId)
    if (!raffle) throw AppException.notFound('entities.raffle', command.raffleId)
    if (!raffle.prizes.some((p) => p.id === command.prizeId)) {
      throw AppException.notFound('entities.raffle_prize', command.prizeId)
    }
    const note = await this.raffleRepo.insertNote({
      prizeId: command.prizeId,
      text: command.text,
      isStatusChange: false,
      createdById: command.userId,
    })
    return toNoteProjection(note)
  }
}
