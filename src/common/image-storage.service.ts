import { Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { createHash, randomUUID } from 'crypto';
import { mkdir, writeFile } from 'fs/promises';
import { extname, join } from 'path';

/**
 * Guarda imágenes subidas.
 * - Si existe CLOUDINARY_URL (cloudinary://API_KEY:API_SECRET@CLOUD_NAME) las sube a Cloudinary,
 *   así no se pierden cuando el servidor se reinicia (Render borra el disco en cada deploy).
 * - Si no, las guarda en ./uploads (útil en desarrollo).
 */
@Injectable()
export class ImageStorageService {
  private readonly logger = new Logger(ImageStorageService.name);

  async save(file: Express.Multer.File, folder = 'phalafito/products'): Promise<string> {
    const cloudinaryUrl = process.env.CLOUDINARY_URL;
    return cloudinaryUrl ? this.uploadToCloudinary(file, cloudinaryUrl, folder) : this.saveToDisk(file);
  }

  private async saveToDisk(file: Express.Multer.File): Promise<string> {
    const name = `${randomUUID()}${extname(file.originalname).toLowerCase()}`;
    await mkdir('uploads', { recursive: true });
    await writeFile(join('uploads', name), file.buffer);
    return `/uploads/${name}`;
  }

  private async uploadToCloudinary(file: Express.Multer.File, cloudinaryUrl: string, folder: string) {
    const { username: apiKey, password: apiSecret, hostname: cloudName } = new URL(cloudinaryUrl);
    const timestamp = Math.floor(Date.now() / 1000).toString();
    // Firma: parámetros ordenados alfabéticamente + secret, en SHA-1
    const signature = createHash('sha1')
      .update(`folder=${folder}&timestamp=${timestamp}${decodeURIComponent(apiSecret)}`)
      .digest('hex');

    const body = new FormData();
    body.append('file', new Blob([new Uint8Array(file.buffer)], { type: file.mimetype }), file.originalname);
    body.append('api_key', decodeURIComponent(apiKey));
    body.append('timestamp', timestamp);
    body.append('folder', folder);
    body.append('signature', signature);

    const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
      method: 'POST',
      body,
    });
    if (!res.ok) {
      this.logger.error(`Cloudinary respondió ${res.status}: ${await res.text()}`);
      throw new InternalServerErrorException('No se pudo guardar la imagen');
    }
    const data = (await res.json()) as { secure_url: string };
    return data.secure_url;
  }
}
