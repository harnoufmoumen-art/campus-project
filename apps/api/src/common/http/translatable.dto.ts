import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

/** JSONB text with one value per language: { ar, fr, en }. */
export class TranslatableTextDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  ar: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  fr: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  en: string;
}
