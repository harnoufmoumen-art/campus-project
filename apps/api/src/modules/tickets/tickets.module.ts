import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { MediaModule } from '../media/media.module';
import { AutoAssignService } from './auto-assign.service';
import { SlaProcessor } from './sla/sla.processor';
import { SLA_QUEUE, SlaService } from './sla/sla.service';
import { TicketsController } from './tickets.controller';
import { TicketsService } from './tickets.service';

@Module({
  imports: [MediaModule, BullModule.registerQueue({ name: SLA_QUEUE })],
  controllers: [TicketsController],
  providers: [TicketsService, AutoAssignService, SlaService, SlaProcessor],
  exports: [TicketsService, SlaService],
})
export class TicketsModule {}
