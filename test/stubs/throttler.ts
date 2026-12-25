// @nestjs/throttler se publica como CommonJS pero importa @nestjs/common (solo ESM),
// algo que el runtime de Jest no soporta. En pruebas unitarias basta con decoradores vacíos.
export const Throttle = (): MethodDecorator & ClassDecorator => () => undefined;
export const SkipThrottle = (): MethodDecorator & ClassDecorator => () => undefined;
export class ThrottlerGuard {
  canActivate() {
    return true;
  }
}
export class ThrottlerModule {
  static forRoot() {
    return { module: ThrottlerModule };
  }
}
