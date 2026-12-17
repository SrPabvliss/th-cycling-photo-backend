import { AuthModule } from '@auth/auth.module'
import { Module } from '@nestjs/common'
import { CqrsModule } from '@nestjs/cqrs'
import { GetMyRecapHandler } from '@recaps/application/queries/get-my-recap'
import { GetMyRecapAvailabilityHandler } from '@recaps/application/queries/get-my-recap-availability'
import { MyRecapsController } from '@recaps/presentation/controllers/my-recaps.controller'

const QueryHandlers = [GetMyRecapHandler, GetMyRecapAvailabilityHandler]

/**
 * The yearly recap of each person. The files are made outside the server and stored in the
 * bucket; this module only reads a person's list of files and signs links to them.
 */
@Module({
  imports: [CqrsModule, AuthModule],
  controllers: [MyRecapsController],
  providers: [...QueryHandlers],
})
export class RecapsModule {}
