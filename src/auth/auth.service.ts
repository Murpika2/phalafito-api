import { Injectable, UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { JwtService } from '@nestjs/jwt';
import { UsersService } from '../users/users.service';
import { LoginDto } from './dto/login.dto';
import { ChangePasswordDto } from './dto/change-password.dto';

@Injectable()
export class AuthService {
  constructor(
    private usersService: UsersService,
    private jwtService: JwtService,
  ) {}

  async login(dto: LoginDto) {
    const user = await this.usersService.findByEmail(dto.email);
    if (!user || !user.active) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    const passwordMatches = await bcrypt.compare(dto.password, user.passwordHash);
    if (!passwordMatches) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    return this.session(user);
  }

  /** Cambia la contraseña y devuelve una sesión nueva (las anteriores dejan de valer). */
  async changePassword(userId: number, dto: ChangePasswordDto) {
    const user = await this.usersService.changeOwnPassword(userId, dto.currentPassword, dto.newPassword);
    // Espera a que el nuevo token tenga fecha posterior al cambio
    await new Promise((r) => setTimeout(r, 1100));
    return this.session(user);
  }

  private session(user: { id: number; name: string; email: string; role: string }) {
    const payload = { sub: user.id, email: user.email, role: user.role };
    return {
      access_token: this.jwtService.sign(payload),
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
    };
  }
}