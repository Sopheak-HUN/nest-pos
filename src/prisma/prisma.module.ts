import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service.js';

/** Global so every feature repository can inject PrismaService directly. */
@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
