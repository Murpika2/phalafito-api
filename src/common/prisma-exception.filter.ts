import {
  ArgumentsHost,
  Catch,
  ConflictException,
  ExceptionFilter,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';

@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter implements ExceptionFilter {
  catch(e: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost) {
    let ex: HttpException;
    if (e.code === 'P2002') {
      ex = new ConflictException('Ya existe un registro con ese valor único');
    } else if (e.code === 'P2025') {
      ex = new NotFoundException('Registro no encontrado');
    } else {
      throw e;
    }

    const res = host.switchToHttp().getResponse();
    res.status(ex.getStatus()).json(ex.getResponse());
  }
}