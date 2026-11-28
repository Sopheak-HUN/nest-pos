import type { Server } from 'node:http';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { appConfig, type AppConfig } from './config/app.config.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
    bufferLogs: true,
  });
  configureApp(app);

  const { port, requestTimeoutMs } = app.get<AppConfig>(appConfig.KEY);

  // Socket-level limits against slow clients (slowloris) and LB keep-alive races.
  const server = app.getHttpServer() as Server;
  server.requestTimeout = requestTimeoutMs + 5_000;
  server.keepAliveTimeout = 65_000; // > typical load balancer idle timeout (60 s)
  server.headersTimeout = 66_000; // must stay above keepAliveTimeout

  await app.listen(port, '0.0.0.0');
}

await bootstrap();
