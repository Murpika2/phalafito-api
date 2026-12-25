import { applyDecorators } from '@nestjs/common';
import { IsString, Matches, MaxLength } from 'class-validator';

/** Contraseña segura: mínimo 8 caracteres, con al menos una letra y un número. */
export const STRONG_PASSWORD = /^(?=.*[A-Za-zÀ-ÿ])(?=.*\d).{8,}$/;

export function IsStrongPassword() {
  return applyDecorators(
    IsString(),
    MaxLength(72), // bcrypt ignora lo que pase de 72 bytes
    Matches(STRONG_PASSWORD, { message: 'La contraseña debe tener al menos 8 caracteres, con letras y números' }),
  );
}
