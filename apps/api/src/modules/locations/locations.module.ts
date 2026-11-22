import { Module } from '@nestjs/common';
import {
  AssetsController,
  BuildingsController,
  CampusesController,
  FloorsController,
  RoomsController,
} from './locations.controller';
import { LocationsService } from './locations.service';
import { QrLabelService } from './qr-label.service';

@Module({
  controllers: [CampusesController, BuildingsController, FloorsController, RoomsController, AssetsController],
  providers: [LocationsService, QrLabelService],
  exports: [LocationsService],
})
export class LocationsModule {}
