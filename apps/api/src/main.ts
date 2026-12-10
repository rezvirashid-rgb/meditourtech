import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';

export async function createApp() {
  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn', 'log'] });
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  const origins = (process.env.WEB_ORIGIN ?? 'http://localhost:3000').split(',');
  app.enableCors({ origin: (o: string | undefined, cb: (e: Error | null, ok?: boolean) => void) => cb(null, !o || origins.includes(o) || /^http:\/\/localhost:\d+$/.test(o)), credentials: true });
  app.setGlobalPrefix('v1');
  const doc = new DocumentBuilder()
    .setTitle('ReVibe Care API')
    .setDescription('AI-powered medical tourism & healthcare ecosystem. Partner endpoints accept X-API-Key.')
    .setVersion('0.1')
    .addBearerAuth()
    .addApiKey({ type: 'apiKey', name: 'X-API-Key', in: 'header' }, 'partner')
    .build();
  SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, doc));
  return app;
}

async function bootstrap() {
  const app = await createApp();
  const port = Number(process.env.PORT ?? 4000);
  await app.listen(port);
  console.log(`ReVibe Care API on http://localhost:${port}/v1  ·  docs http://localhost:${port}/docs`);
}

if (require.main === module) void bootstrap();
