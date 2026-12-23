import { Logger, ValidationPipe } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { NestFactory, Reflector } from '@nestjs/core'
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger'
import cookieParser from 'cookie-parser'
import { AppModule } from './app.module'
import { GlobalExceptionFilter } from './shared/http/filters/global-exception.filter'
import { ResponseInterceptor } from './shared/http/interceptors/response.interceptor'
import {
  loadSwaggerTranslations,
  translateDocument,
} from './shared/http/swagger/swagger-i18n.transformer'

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    // The WhatsApp webhook is signed over the exact bytes Meta sent.
    rawBody: true,
  })
  const configService = app.get(ConfigService)
  const reflector = app.get(Reflector)
  const logger = new Logger('Bootstrap')

  app.use(cookieParser())
  app.setGlobalPrefix('api/v1')

  // Trust the first proxy hop so req.ip reflects the real client IP via
  // X-Forwarded-For (Cloudflare/Render/etc. set this). Required for
  // ThrottlerGuard to rate-limit per actual user — otherwise every
  // request would share the edge proxy's IP and global throttles would
  // accidentally cap the whole app at the per-IP limit.
  app.getHttpAdapter().getInstance().set('trust proxy', 1)

  const corsOrigin = configService.get('cors.origin', '*')
  const allowedOrigins = corsOrigin.split(',').map((o: string) => o.trim())
  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      if (!origin || allowedOrigins.includes('*')) return callback(null, true)
      const allowed = allowedOrigins.some((pattern: string) =>
        pattern.includes('*') ? origin.endsWith(pattern.replace('*', '')) : origin === pattern,
      )
      callback(allowed ? null : new Error('CORS'), allowed)
    },
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    credentials: true,
    // A signed-in request carries Authorization, so the browser asks permission first (OPTIONS).
    // Without this it asks again every few seconds, per URL: two trips for each call. Two hours is
    // the most Chrome keeps it; other browsers stop at their own limit.
    maxAge: 7200,
  })

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
    }),
  )

  app.useGlobalFilters(new GlobalExceptionFilter())
  app.useGlobalInterceptors(new ResponseInterceptor(reflector))

  const nodeEnv = configService.get<string>('nodeEnv')

  if (nodeEnv !== 'production') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Cycling Photo Classification API')
      .setDescription(
        'Automated cycling photography classification system using AI cloud services.',
      )
      .setVersion('0.1.0')
      .addBearerAuth()
      .build()

    const documentEn = SwaggerModule.createDocument(app, swaggerConfig)

    const esTranslations = loadSwaggerTranslations('es')
    const documentEs = translateDocument(documentEn, esTranslations)

    SwaggerModule.setup('api/docs/en', app, documentEn, {
      jsonDocumentUrl: '/api/docs/en-json',
      yamlDocumentUrl: '/api/docs/en-yaml',
    })

    SwaggerModule.setup('api/docs/es', app, documentEs, {
      jsonDocumentUrl: '/api/docs/es-json',
      yamlDocumentUrl: '/api/docs/es-yaml',
    })

    app
      .getHttpAdapter()
      .getInstance()
      .get('/api/docs', (_req: unknown, res: { redirect: (url: string) => void }) =>
        res.redirect('/api/docs/en'),
      )

    logger.log('Swagger UI: /api/docs/en (English) | /api/docs/es (Spanish)')
  }

  const port = configService.get<number>('port', 3000)

  await app.listen(port)
  logger.log(`Application running on port ${port} [${nodeEnv}]`)
}
bootstrap()
