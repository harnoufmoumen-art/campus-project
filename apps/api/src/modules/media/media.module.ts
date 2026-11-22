import { BullModule } from '@nestjs/bullmq';
import { Body, Controller, HttpCode, Module, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { UploadUrlDto } from './media.dto';
import { MediaProcessor } from './media.processor';
import { MEDIA_QUEUE, MediaService } from './media.service';

@ApiTags('Media')
@ApiBearerAuth()
@Controller('media')
export class MediaController {
  constructor(private readonly media: MediaService) {}

  /**
   * Get a pre-signed PUT URL. Upload the file with the returned method + headers,
   * then reference the `key` in POST /tickets (BEFORE) or POST /tickets/:id/resolve (AFTER).
   */
  @Post('upload-url')
  @HttpCode(200)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  uploadUrl(@Body() dto: UploadUrlDto) {
    return this.media.createUploadUrl(dto);
  }
}

@Module({
  imports: [BullModule.registerQueue({ name: MEDIA_QUEUE })],
  controllers: [MediaController],
  providers: [MediaService, MediaProcessor],
  exports: [MediaService],
})
export class MediaModule {}
