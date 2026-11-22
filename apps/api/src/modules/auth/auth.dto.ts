import { IsEmail, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class LoginDto {
  @IsEmail()
  email: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  password: string;

  /** Organization slug; only needed when the same email exists in several tenants. */
  @IsOptional()
  @IsString()
  tenantSlug?: string;
}

export class RefreshDto {
  @IsString()
  @MinLength(20)
  refreshToken: string;
}

export class LogoutDto {
  @IsOptional()
  @IsString()
  refreshToken?: string;

  /** Device push token to unregister on logout (mobile). */
  @IsOptional()
  @IsString()
  deviceToken?: string;
}

export class TokenPairResponse {
  accessToken: string;
  refreshToken: string;
  /** seconds */
  accessTokenExpiresIn: number;
  /** seconds */
  refreshTokenExpiresIn: number;
}
