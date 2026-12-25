import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private prisma: PrismaService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: process.env.JWT_SECRET as string,
    });
  }

  /**
   * Revisa el usuario en cada petición: si lo desactivaron o cambió su contraseña
   * después de iniciar sesión, la sesión deja de valer. El rol también se toma de la base,
   * así un cambio de rol aplica de inmediato.
   */
  async validate(payload: { sub: number; iat?: number }) {
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, email: true, role: true, active: true, passwordChangedAt: true },
    });
    if (!user || !user.active) throw new UnauthorizedException('Tu usuario no está activo');
    // iat viene en segundos: todo token emitido en el mismo segundo del cambio o antes queda inválido
    // (el token nuevo que entrega el cambio de contraseña se firma más de 1 s después)
    if (user.passwordChangedAt && payload.iat && payload.iat <= Math.floor(user.passwordChangedAt.getTime() / 1000)) {
      throw new UnauthorizedException('Tu contraseña cambió; inicia sesión de nuevo');
    }
    return { userId: user.id, email: user.email, role: user.role };
  }
}
