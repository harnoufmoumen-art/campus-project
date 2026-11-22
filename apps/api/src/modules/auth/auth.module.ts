import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { env } from '../../common/env';
import { DevicesController } from '../devices/devices.controller';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

@Global()
@Module({
  imports: [
    JwtModule.registerAsync({
      useFactory: () => ({ secret: env.jwtAccessSecret, signOptions: { expiresIn: env.jwtAccessTtl } }),
    }),
  ],
  controllers: [AuthController, DevicesController],
  providers: [AuthService],
  exports: [JwtModule, AuthService],
})
export class AuthModule {}
