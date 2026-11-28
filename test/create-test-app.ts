import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';

type Customize = (builder: TestingModuleBuilder) => TestingModuleBuilder;

/** Boots the real AppModule with the production HTTP setup (configureApp). */
export const createTestApp = async (
  customize: Customize = (builder) => builder,
): Promise<NestExpressApplication> => {
  const moduleRef = await customize(
    Test.createTestingModule({ imports: [AppModule] }),
  ).compile();

  const app = moduleRef.createNestApplication<NestExpressApplication>({
    bodyParser: false,
    bufferLogs: true,
  });
  configureApp(app);
  await app.init();
  return app;
};
