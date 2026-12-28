import { CreateRaffleDto } from '../create-raffle/create-raffle.dto'

/** Full replace: the same body as the creation; prizes sent with their `id` keep it. */
export class UpdateRaffleDto extends CreateRaffleDto {}
