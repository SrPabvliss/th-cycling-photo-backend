import { Controller, Get, Param } from '@nestjs/common'
import { QueryBus } from '@nestjs/cqrs'
import { ApiBearerAuth, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger'
import { GetMyRecapQuery, MyRecapProjection } from '@recaps/application/queries/get-my-recap'
import {
  GetMyRecapAvailabilityQuery,
  MyRecapAvailabilityProjection,
} from '@recaps/application/queries/get-my-recap-availability'
import { CurrentUser, type ICurrentUser } from '@shared/auth'
import { Authenticated } from '@shared/authorization/presentation/decorators/authenticated.decorator'
import { ApiEnvelopeErrorResponse, ApiEnvelopeResponse, SuccessMessage } from '@shared/http'

/** A year that is not a plain number never matches a recap. */
const yearOf = (value: string): number => (/^\d{4}$/.test(value) ? Number(value) : Number.NaN)

@ApiTags('My Recaps')
@ApiBearerAuth()
@Controller('recaps')
export class MyRecapsController {
  constructor(private readonly queryBus: QueryBus) {}

  @Authenticated()
  @Get(':year/me/availability')
  @SuccessMessage('success.FETCHED', { entity: 'entities.recap' })
  @ApiOperation({ summary: 'Tell whether I have a recap of that year to open' })
  @ApiParam({ name: 'year', description: 'Titan TV year, e.g. 2026' })
  @ApiEnvelopeResponse({
    status: 200,
    description: 'Whether my recap can be opened',
    type: MyRecapAvailabilityProjection,
  })
  async availability(@CurrentUser() user: ICurrentUser, @Param('year') year: string) {
    return this.queryBus.execute(
      new GetMyRecapAvailabilityQuery(user.userId, user.email, yearOf(year)),
    )
  }

  @Authenticated()
  @Get(':year/me')
  @SuccessMessage('success.FETCHED', { entity: 'entities.recap' })
  @ApiOperation({ summary: 'Get my recap of that year, with signed links to its files' })
  @ApiParam({ name: 'year', description: 'Titan TV year, e.g. 2026' })
  @ApiEnvelopeResponse({
    status: 200,
    description: 'My recap with signed links (1 h)',
    type: MyRecapProjection,
  })
  @ApiEnvelopeErrorResponse({ status: 404, description: 'I have no recap of that year' })
  async mine(@CurrentUser() user: ICurrentUser, @Param('year') year: string) {
    return this.queryBus.execute(new GetMyRecapQuery(user.userId, user.email, yearOf(year)))
  }
}
