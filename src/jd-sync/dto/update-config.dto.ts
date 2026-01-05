import { IsString, IsNotEmpty, IsOptional } from 'class-validator';

export class UpdateConfigDto {
  @IsString()
  @IsNotEmpty()
  curlCommand: string;

  @IsString()
  @IsOptional()
  name?: string;
}
