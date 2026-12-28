import * as path from 'node:path'
import { BullModule } from '@nestjs/bullmq'
import { type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common'
import { ConfigModule, ConfigService } from '@nestjs/config'
import { APP_GUARD } from '@nestjs/core'
import { EventEmitterModule } from '@nestjs/event-emitter'
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler'
import { AcceptLanguageResolver, I18nModule, QueryResolver } from 'nestjs-i18n'
import { AppController } from './app.controller'
import { AppService } from './app.service'
import configuration from './config/configuration'
import { validate } from './config/env.validation'
import { AuthModule } from './modules/auth/auth.module'
import { JwtAuthGuard } from './modules/auth/infrastructure/guards/jwt-auth.guard'
import { BillingModule } from './modules/billing/billing.module'
import { CartModule } from './modules/cart/cart.module'
import { ClassificationsModule } from './modules/classifications/classifications.module'
import { ContractsModule } from './modules/contracts/contracts.module'
import { CostsModule } from './modules/costs/costs.module'
import { DeliveriesModule } from './modules/deliveries/deliveries.module'
import { EventAssetsModule } from './modules/event-assets/event-assets.module'
import { EventTypesModule } from './modules/event-types/event-types.module'
import { EventsModule } from './modules/events/events.module'
import { LocationsModule } from './modules/locations/locations.module'
import { MailModule } from './modules/mail/mail.module'
import { NotificationsModule } from './modules/notifications/notifications.module'
import { OperatorModule } from './modules/operator/operator.module'
import { OrdersModule } from './modules/orders/orders.module'
import { ParticipantCategoriesModule } from './modules/participant-categories/participant-categories.module'
import { PaymentsModule } from './modules/payments/payments.module'
import { PhotoCategoriesModule } from './modules/photo-categories/photo-categories.module'
import { PhotosModule } from './modules/photos/photos.module'
import { PreviewsModule } from './modules/previews/previews.module'
import { PricingModule } from './modules/pricing/pricing.module'
import { RafflesModule } from './modules/raffles/raffles.module'
import { RecapsModule } from './modules/recaps/recaps.module'
import { TenantsModule } from './modules/tenants/tenants.module'
import { UsersModule } from './modules/users/users.module'
import { WhatsappModule } from './modules/whatsapp/whatsapp.module'
import { AiPipelineModule } from './shared/ai-pipeline/ai-pipeline.module'
import { AuthorizationModule } from './shared/authorization/authorization.module'
import { PermissionGuard } from './shared/authorization/infrastructure/guards/permission.guard'
import { CloudflareModule } from './shared/cloudflare/cloudflare.module'
import { CryptoModule } from './shared/crypto'
import { FeatureFlagsModule } from './shared/feature-flags'
import { RequestIdMiddleware } from './shared/http/middleware/request-id.middleware'
import { PrismaModule } from './shared/infrastructure/prisma/prisma.module'
import { PaymentGatewaysModule } from './shared/payment-gateways'
import { RikuchiyModule } from './shared/rikuchiy/rikuchiy.module'
import { StorageModule } from './shared/storage/storage.module'
import { YupanaModule } from './shared/yupana/yupana.module'

@Module({
  imports: [
    ConfigModule.forRoot({
      envFilePath: [`.env.${process.env.NODE_ENV || 'development'}`, '.env'],
      validate,
      load: [configuration],
      isGlobal: true,
    }),
    I18nModule.forRoot({
      fallbackLanguage: 'en',
      loaderOptions: {
        path: path.join(__dirname, '/i18n/'),
        watch: true,
      },
      resolvers: [{ use: QueryResolver, options: ['lang'] }, AcceptLanguageResolver],
    }),
    BullModule.forRootAsync({
      useFactory: (config: ConfigService) => ({
        connection: {
          host: config.get<string>('redis.host', 'localhost'),
          port: config.get<number>('redis.port', 6394),
          password: config.get<string>('redis.password'),
        },
      }),
      inject: [ConfigService],
    }),
    ThrottlerModule.forRoot([
      // Global DoS guards (per IP, evaluated by ThrottlerGuard). Sized to
      // accommodate bursty admin/operator flows (review queue + photo
      // detail + invalidation refetches) while still bounding abuse.
      { name: 'short', ttl: 1000, limit: 1000 },
      { name: 'medium', ttl: 10000, limit: 5000 },
      { name: 'long', ttl: 60000, limit: 15000 },
      // Endpoint-scoped throttler for sensitive public token lookups.
      // Named throttlers registered here apply to EVERY route by default;
      // the high limit acts as a no-op for unrelated endpoints, and
      // @Throttle({ sensitive_token: { limit: 10, ttl: 60000 } }) on the
      // delivery/preview controllers tightens it where it matters.
      { name: 'sensitive_token', ttl: 60000, limit: 100000 },
    ]),
    EventEmitterModule.forRoot(),
    PrismaModule,
    AuthorizationModule,
    StorageModule,
    CloudflareModule,
    CryptoModule,
    PaymentGatewaysModule,
    NotificationsModule,
    AiPipelineModule,
    YupanaModule,
    RikuchiyModule,
    FeatureFlagsModule,
    CartModule,
    ClassificationsModule,
    ContractsModule,
    CostsModule,
    DeliveriesModule,
    EventAssetsModule,
    EventTypesModule,
    EventsModule,
    LocationsModule,
    MailModule,
    OperatorModule,
    OrdersModule,
    PaymentsModule,
    PricingModule,
    ParticipantCategoriesModule,
    PhotoCategoriesModule,
    PhotosModule,
    PreviewsModule,
    RecapsModule,
    WhatsappModule,
    RafflesModule,
    TenantsModule,
    UsersModule,
    BillingModule,
    AuthModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: PermissionGuard },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(RequestIdMiddleware).forRoutes('{*splat}')
  }
}
