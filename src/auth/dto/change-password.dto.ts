import { IsNotEmpty, IsString } from 'class-validator';
import { IsStrongPassword } from '../password';

export class ChangePasswordDto {
  @IsString()
  @IsNotEmpty()
  currentPassword: string;

  @IsStrongPassword()
  newPassword: string;
}
