import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type * as SharpNs from 'sharp';

/**
 * sharp se carga bajo demanda: si el binario nativo no corresponde a la máquina
 * (p. ej. node_modules instalado en otra arquitectura), el servidor arranca igual
 * y las imágenes se suben en su formato original hasta reinstalar dependencias.
 */
let sharpLoader: (typeof SharpNs) | null | undefined;
function loadSharp(): typeof SharpNs | null {
  if (sharpLoader === undefined) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      sharpLoader = require('sharp');
    } catch (error) {
      sharpLoader = null;
      new Logger('SupabaseStorageService').error(
        `sharp no disponible, las imágenes NO se convertirán a WebP: ${error?.message}`,
      );
    }
  }
  return sharpLoader ?? null;
}

/** Lado máximo (px) de las imágenes guardadas: suficiente para pantallas retina sin pesar de más. */
const MAX_IMAGE_SIDE = 1600;
/** Calidad WebP: ~80 se ve igual que el original y pesa 25-35% menos que un JPEG. */
const WEBP_QUALITY = 80;
/** Nombres únicos por timestamp → el archivo nunca cambia, el CDN puede cachearlo 1 año. */
const IMMUTABLE_CACHE_SECONDS = '31536000';
/** Supabase nunca debe dejar colgada una petición (subir una foto grande tarda unos segundos, no minutos). */
const SUPABASE_TIMEOUT_MS = 30_000;

/** fetch con tiempo límite: si no responde a tiempo se cancela con error en lugar de quedarse esperando. */
function fetchWithTimeout(ms: number): typeof fetch {
  return (input: any, init?: any) =>
    fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(ms) });
}

@Injectable()
export class SupabaseStorageService {
  private supabase: SupabaseClient;
  private readonly logger = new Logger(SupabaseStorageService.name);

  constructor(private configService: ConfigService) {
    const supabaseUrl = this.configService.get<string>('SUPABASE_URL');
    const supabaseAnonKey = this.configService.get<string>('SUPABASE_ANON_KEY');
    const supabaseServiceKey = this.configService.get<string>(
      'SUPABASE_SERVICE_ROLE_KEY',
    );

    if (!supabaseUrl || !supabaseAnonKey) {
      throw new Error(
        'SUPABASE_URL y SUPABASE_ANON_KEY deben estar configurados',
      );
    }

    // Usar service key para todas las operaciones de storage
    this.supabase = createClient(
      supabaseUrl,
      supabaseServiceKey || supabaseAnonKey,
      { global: { fetch: fetchWithTimeout(SUPABASE_TIMEOUT_MS) } },
    );
    this.serviceKey = supabaseServiceKey;
  }

  private serviceKey?: string;

  /** Buckets que ya sabemos que existen: evita pedir la lista a Supabase en cada subida. */
  private readonly knownBuckets = new Set<string>();
  /** Petición de listBuckets en curso, compartida si llegan varias subidas a la vez. */
  private bucketsInFlight: Promise<string[]> | null = null;

  private async fetchBucketNames(): Promise<string[]> {
    if (!this.bucketsInFlight) {
      this.bucketsInFlight = (async () => {
        const { data: buckets, error } = await this.supabase.storage.listBuckets();
        if (error) {
          throw new Error(`Error al verificar buckets: ${error.message}`);
        }
        const names = (buckets ?? []).map((b) => b.name);
        names.forEach((n) => this.knownBuckets.add(n));
        return names;
      })().finally(() => {
        this.bucketsInFlight = null;
      });
    }
    return this.bucketsInFlight;
  }

  /** Lanza si el bucket no existe. Solo consulta a Supabase la primera vez por bucket. */
  private async assertBucketExists(bucket: string): Promise<void> {
    if (this.knownBuckets.has(bucket)) return;
    const names = await this.fetchBucketNames();
    if (!names.includes(bucket)) {
      this.logger.error(`Bucket '${bucket}' no encontrado. Buckets disponibles:`, names);
      throw new Error(
        `El bucket '${bucket}' no existe. Buckets disponibles: ${names.join(', ')}`,
      );
    }
  }

  /**
   * Convierte cualquier imagen (jpg/png/gif/webp) a WebP, corrige la orientación EXIF,
   * quita metadatos y limita el tamaño. Si sharp falla, devuelve el original para no
   * romper la subida.
   */
  private async toOptimizedWebp(
    input: Buffer,
    imageType: string,
  ): Promise<{ buffer: Buffer; contentType: string; extension: string }> {
    try {
      const sharp = loadSharp();
      if (!sharp) throw new Error('sharp no disponible');
      const animated = imageType.toLowerCase() === 'gif';
      const output = await (sharp as any)(input, { animated, failOn: 'none' })
        .rotate()
        .resize({
          width: MAX_IMAGE_SIDE,
          height: MAX_IMAGE_SIDE,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .webp({ quality: WEBP_QUALITY, effort: 4 })
        .toBuffer();
      return { buffer: output, contentType: 'image/webp', extension: 'webp' };
    } catch (error) {
      this.logger.warn(
        `No se pudo convertir a WebP (${imageType}), se sube el original: ${error?.message}`,
      );
      return {
        buffer: input,
        contentType: `image/${imageType}`,
        extension: this.getFileExtension(imageType),
      };
    }
  }

  /**
   * Convierte base64 a buffer y sube la imagen a Supabase Storage
   */
  async uploadImageFromBase64(
    base64Data: string,
    fileName: string,
    bucket: string = 'profile-photos',
  ): Promise<string> {
    try {
      // Validar entrada
      if (!base64Data || typeof base64Data !== 'string') {
        throw new Error('Datos base64 inválidos o vacíos');
      }

      base64Data = this.coerceToDataUrlImageBase64(base64Data);

      // Validar que sea base64 válido
      if (!this.isValidBase64Image(base64Data)) {
        throw new Error('Formato de imagen base64 inválido');
      }

      // Extraer el tipo de imagen del base64
      const imageType = this.extractImageType(base64Data);

      // Convertir base64 a buffer
      let buffer: Buffer;
      try {
        buffer = this.base64ToBuffer(base64Data);
        if (!buffer || buffer.length === 0) {
          throw new Error('Error al convertir base64 a buffer');
        }
      } catch (bufferError) {
        this.logger.error('Error al convertir base64 a buffer:', bufferError);
        throw new Error('Error al procesar los datos de la imagen');
      }

      // Verificar el bucket (cacheado) y optimizar a WebP en paralelo
      const [, optimized] = await Promise.all([
        this.assertBucketExists(bucket),
        this.toOptimizedWebp(buffer, imageType),
      ]);

      // Generar nombre único para el archivo
      const uniqueFileName = `${Date.now()}-${fileName}.${optimized.extension}`;

      // Subir a Supabase Storage
      const { data, error } = await this.supabase.storage
        .from(bucket)
        .upload(uniqueFileName, optimized.buffer, {
          contentType: optimized.contentType,
          cacheControl: IMMUTABLE_CACHE_SECONDS,
          upsert: false,
        });

      if (error) {
        this.logger.error('Error al subir imagen a Supabase:', error);

        // Si el error es que el bucket no existe, dar un mensaje más claro
        if (
          error.message.includes('not found') ||
          error.message.includes('does not exist')
        ) {
          throw new Error(
            `El bucket '${bucket}' no existe. Por favor, créalo desde el dashboard de Supabase.`,
          );
        }

        throw new Error(`Error al subir imagen: ${error.message}`);
      }

      if (!data) {
        throw new Error('No se recibieron datos de respuesta de Supabase');
      }

      // Obtener URL pública
      const { data: urlData } = this.supabase.storage
        .from(bucket)
        .getPublicUrl(uniqueFileName);

      if (!urlData || !urlData.publicUrl) {
        throw new Error('No se pudo obtener la URL pública de la imagen');
      }

      this.logger.log(
        `Imagen subida: ${uniqueFileName} (${Math.round(buffer.length / 1024)}KB → ${Math.round(optimized.buffer.length / 1024)}KB)`,
      );
      return urlData.publicUrl;
    } catch (error) {
      this.logger.error('Error en uploadImageFromBase64:', error);
      // Re-lanzar el error original si ya tiene un mensaje específico
      if (
        error.message &&
        !error.message.includes('Error al procesar y subir la imagen')
      ) {
        throw error;
      }
      throw new Error(`Error al procesar y subir la imagen: ${error.message}`);
    }
  }

  /**
   * Sube múltiples imágenes desde base64
   */
  async uploadMultipleImagesFromBase64(
    base64Images: string[],
    fileNamePrefix: string,
    bucket: string = 'profile-photos',
  ): Promise<string[]> {
    if (!base64Images || base64Images.length === 0) {
      this.logger.log('No hay imágenes para subir');
      return [];
    }

    // Separar URLs de imágenes base64
    const existingUrls: string[] = [];
    const validImages: string[] = [];
    const invalidImages: number[] = [];

    base64Images.forEach((base64, index) => {
      // Si es una URL, guardarla directamente
      if (base64.startsWith('http://') || base64.startsWith('https://')) {
        existingUrls.push(base64);
      } else if (this.isValidBase64Image(base64)) {
        validImages.push(base64);
      } else {
        invalidImages.push(index);
        this.logger.warn(`Imagen ${index + 1} tiene formato base64 inválido`);
      }
    });

    if (invalidImages.length > 0) {
      this.logger.warn(
        `${invalidImages.length} imágenes tienen formato inválido y serán omitidas`,
      );
    }

    // Si solo hay URLs, retornarlas directamente
    if (validImages.length === 0 && existingUrls.length > 0) {
      return existingUrls;
    }

    if (validImages.length === 0 && existingUrls.length === 0) {
      throw new Error('No hay imágenes válidas para subir');
    }

    // Verificar el bucket una sola vez (cacheado)
    await this.assertBucketExists(bucket);

    // Subir todas en paralelo (conserva el orden)
    const uploadResults: Array<{
      success: boolean;
      url?: string;
      error?: string;
      index: number;
    }> = await Promise.all(
      validImages.map(async (img, i) => {
        try {
          const url = await this.uploadImageFromBase64(
            img,
            `${fileNamePrefix}-${i}`,
            bucket,
          );
          return { success: true, url, index: i };
        } catch (error) {
          this.logger.error(`Error subiendo imagen ${i + 1}:`, error);
          return {
            success: false,
            error: error?.message || 'Error desconocido',
            index: i,
          };
        }
      }),
    );

    // Separar resultados exitosos y fallidos
    const successfulUploads = uploadResults.filter((result) => result.success);
    const failedUploads = uploadResults.filter((result) => !result.success);

    if (successfulUploads.length === 0) {
      throw new Error('No se pudo subir ninguna imagen');
    }

    if (failedUploads.length > 0) {
      this.logger.warn(
        `${failedUploads.length} imágenes fallaron al subir:`,
        failedUploads.map((f) => `Imagen ${f.index + 1}: ${f.error}`),
      );
    }

    const uploadedUrls = successfulUploads.map((result) => result.url!);
    this.logger.log(
      `${uploadedUrls.length} imágenes subidas exitosamente de ${validImages.length} intentadas`,
    );

    // Combinar URLs existentes con URLs subidas
    const allUrls = [...existingUrls, ...uploadedUrls];
    return allUrls;
  }

  /**
   * Sube foto de perfil específicamente
   */
  async uploadProfilePhoto(
    base64Data: string,
    userId: number,
  ): Promise<string> {
    if (base64Data.startsWith('http://') || base64Data.startsWith('https://')) {
      return base64Data;
    }
    return this.uploadImageFromBase64(
      base64Data,
      `profile-${userId}`,
      'profile-photos',
    );
  }

  /**
   * Sube imagen de fondo específicamente
   */
  async uploadBackgroundImage(
    base64Data: string,
    userId: number,
  ): Promise<string> {
    if (base64Data.startsWith('http://') || base64Data.startsWith('https://')) {
      return base64Data;
    }
    return this.uploadImageFromBase64(
      base64Data,
      `background-${userId}`,
      'profile-photos',
    ); // Usar el mismo bucket por ahora
  }

  /**
   * Sube foto de perfil de empresa específicamente
   */
  async uploadCompanyPhoto(
    base64Data: string,
    companyId: number,
  ): Promise<string> {
    if (base64Data.startsWith('http://') || base64Data.startsWith('https://')) {
      return base64Data;
    }
    await this.ensureBucketExists('company-photos');
    return this.uploadImageFromBase64(
      base64Data,
      `company-${companyId}`,
      'company-photos',
    );
  }

  /**
   * Sube foto de perfil de sucursal específicamente
   */
  async uploadBranchPhoto(
    base64Data: string,
    branchId: number,
  ): Promise<string> {
    if (base64Data.startsWith('http://') || base64Data.startsWith('https://')) {
      return base64Data;
    }
    await this.ensureBucketExists('branch-photos');
    return this.uploadImageFromBase64(
      base64Data,
      `branch-${branchId}`,
      'branch-photos',
    );
  }

  /**
   * Sube fotos de trabajo específicamente
   */
  async uploadWorkPhotos(
    base64Images: string[],
    userId: number,
  ): Promise<string[]> {
    return this.uploadMultipleImagesFromBase64(
      base64Images,
      `work-${userId}`,
      'profile-photos',
    ); // Usar el mismo bucket por ahora
  }

  /**
   * Sube imágenes de propuesta de trabajo específicamente
   */
  async uploadProposalImages(
    base64Images: string[],
    proposalId: number,
  ): Promise<string[]> {
    // Asegurar que el bucket job-proposals existe
    await this.ensureBucketExists('job-proposals');
    return this.uploadMultipleImagesFromBase64(
      base64Images,
      `proposal-${proposalId}`,
      'job-proposals',
    );
  }

  /**
   * Sube una imagen de propuesta de trabajo específicamente
   */
  async uploadProposalImage(
    base64Data: string,
    proposalId: number,
    imageIndex: number = 0,
  ): Promise<string> {
    if (base64Data.startsWith('http://') || base64Data.startsWith('https://')) {
      return base64Data;
    }
    // Asegurar que el bucket job-proposals existe
    await this.ensureBucketExists('job-proposals');
    return this.uploadImageFromBase64(
      base64Data,
      `proposal-${proposalId}-${imageIndex}`,
      'job-proposals',
    );
  }

  /** Imagen principal de un ítem de catálogo (mismo flujo base64 que foto de perfil). */
  async uploadCatalogItemMainImage(
    base64Data: string,
    fileNamePrefix: string,
  ): Promise<string> {
    if (base64Data.startsWith('http://') || base64Data.startsWith('https://')) {
      return base64Data;
    }
    await this.ensureBucketExists('catalog-item-images');
    return this.uploadImageFromBase64(
      base64Data,
      fileNamePrefix,
      'catalog-item-images',
    );
  }

  /** Galería de ítem de catálogo (varias base64). */
  async uploadCatalogItemGalleryImages(
    base64Images: string[],
    fileNamePrefix: string,
  ): Promise<string[]> {
    if (!base64Images?.length) {
      return [];
    }
    await this.ensureBucketExists('catalog-item-images');
    return this.uploadMultipleImagesFromBase64(
      base64Images,
      fileNamePrefix,
      'catalog-item-images',
    );
  }

  /** Foto de material / requerimiento extra (cita, trabajo, propuesta). */
  async uploadWorkExtraItemPhoto(
    base64Data: string,
    fileNamePrefix: string,
  ): Promise<string> {
    if (base64Data.startsWith('http://') || base64Data.startsWith('https://')) {
      return base64Data;
    }
    await this.ensureBucketExists('work-extra-images');
    return this.uploadImageFromBase64(
      base64Data,
      fileNamePrefix,
      'work-extra-images',
    );
  }

  /**
   * Asegura que un bucket existe, si no existe lo crea
   */
  async ensureBucketExists(bucketName: string): Promise<void> {
    if (this.knownBuckets.has(bucketName)) return;
    try {
      const names = await this.fetchBucketNames();
      if (names.includes(bucketName)) {
        return;
      }

      // Crear el bucket si no existe
      this.logger.log(`Creando bucket '${bucketName}'...`);
      await this.createBucketWithServiceKey(bucketName, true);
      this.knownBuckets.add(bucketName);
      this.logger.log(`Bucket '${bucketName}' creado exitosamente`);
    } catch (error) {
      this.logger.error(`Error asegurando bucket '${bucketName}':`, error);
      throw new Error(
        `Error al crear bucket '${bucketName}': ${error.message}`,
      );
    }
  }

  /**
   * Elimina una imagen de Supabase Storage
   */
  async deleteImage(
    filePath: string,
    bucket: string = 'user-images',
  ): Promise<boolean> {
    try {
      const { error } = await this.supabase.storage
        .from(bucket)
        .remove([filePath]);

      if (error) {
        this.logger.error('Error al eliminar imagen:', error);
        return false;
      }

      this.logger.log(`Imagen eliminada: ${filePath}`);
      return true;
    } catch (error) {
      this.logger.error('Error en deleteImage:', error);
      return false;
    }
  }

  /**
   * Elimina imágenes de propuesta de trabajo específicamente
   */
  async deleteProposalImages(imageUrls: string[]): Promise<boolean> {
    try {
      if (!imageUrls || imageUrls.length === 0) {
        return true;
      }

      // Extraer nombres de archivo de las URLs
      const filePaths = imageUrls.map((url) => {
        const urlParts = url.split('/');
        return urlParts[urlParts.length - 1];
      });

      const { error } = await this.supabase.storage
        .from('job-proposals')
        .remove(filePaths);

      if (error) {
        this.logger.error('Error al eliminar imágenes de propuesta:', error);
        return false;
      }

      this.logger.log(`${filePaths.length} imágenes de propuesta eliminadas`);
      return true;
    } catch (error) {
      this.logger.error('Error en deleteProposalImages:', error);
      return false;
    }
  }

  /**
   * Acepta `data:image/...;base64,...` o base64 crudo (PNG/JPEG/GIF/WebP) y devuelve data-URL.
   */
  private coerceToDataUrlImageBase64(raw: string): string {
    const trimmed = raw.trim();
    if (/^data:image\/(jpeg|jpg|png|gif|webp);base64,/i.test(trimmed)) {
      return trimmed;
    }
    const compact = trimmed.replace(/\s+/g, '');
    if (compact.startsWith('iVBORw0KGgo')) {
      return `data:image/png;base64,${compact}`;
    }
    if (compact.startsWith('/9j/')) {
      return `data:image/jpeg;base64,${compact}`;
    }
    if (compact.startsWith('R0lGOD')) {
      return `data:image/gif;base64,${compact}`;
    }
    if (compact.startsWith('UklGR')) {
      return `data:image/webp;base64,${compact}`;
    }
    // Fallback: si no coincide con ningún patrón conocido, asumir PNG
    this.logger.warn(
      `No se pudo detectar el tipo de imagen (primeros caracteres: ${compact.substring(0, 20)}), usando PNG como fallback`,
    );
    return `data:image/png;base64,${compact}`;
  }

  /**
   * Valida si el string es un base64 de imagen válido
   */
  private isValidBase64Image(base64: string): boolean {
    try {
      // Verificar que no esté vacío
      if (!base64 || typeof base64 !== 'string') {
        return false;
      }

      // Verificar formato base64 de imagen
      const imageRegex = /^data:image\/(jpeg|jpg|png|gif|webp);base64,/;
      if (!imageRegex.test(base64)) {
        return false;
      }

      // Extraer solo la parte base64 (sin el prefijo data:image/...;base64,)
      const base64Data = base64.replace(/^data:image\/[a-z]+;base64,/, '');

      // Verificar que la parte base64 no esté vacía
      if (!base64Data || base64Data.length === 0) {
        return false;
      }

      // Verificar que sea base64 válido usando una expresión regular más estricta
      const base64Regex = /^[A-Za-z0-9+/]*={0,2}$/;
      if (!base64Regex.test(base64Data)) {
        return false;
      }

      // Verificar que la longitud sea múltiplo de 4 (requisito de base64)
      if (base64Data.length % 4 !== 0) {
        return false;
      }

      // Intentar decodificar para verificar que es válido
      try {
        Buffer.from(base64Data, 'base64');
        return true;
      } catch (decodeError) {
        return false;
      }
    } catch (error) {
      return false;
    }
  }

  /**
   * Extrae el tipo de imagen del base64
   */
  private extractImageType(base64: string): string {
    const match = base64.match(/^data:image\/([a-zA-Z]*);base64,/);
    return match ? match[1] : 'jpeg';
  }

  /**
   * Obtiene la extensión de archivo basada en el tipo de imagen
   */
  private getFileExtension(imageType: string): string {
    const extensions: { [key: string]: string } = {
      jpeg: 'jpg',
      jpg: 'jpg',
      png: 'png',
      gif: 'gif',
      webp: 'webp',
    };
    return extensions[imageType.toLowerCase()] || 'jpg';
  }

  /**
   * Convierte base64 a buffer
   */
  private base64ToBuffer(base64: string): Buffer {
    // Remover el prefijo data:image/...;base64,
    const base64Data = base64.replace(/^data:image\/[a-z]+;base64,/, '');
    return Buffer.from(base64Data, 'base64');
  }

  /**
   * Genera un nombre de archivo único basado en el tipo de imagen
   */
  generateUniqueFileName(originalName: string, imageType: string): string {
    const timestamp = Date.now();
    const randomString = Math.random().toString(36).substring(2, 8);
    const extension = this.getFileExtension(imageType);
    return `${originalName}-${timestamp}-${randomString}.${extension}`;
  }

  /**
   * Crea un nuevo bucket en Supabase Storage
   */
  async createBucket(
    bucketName: string,
    isPublic: boolean = true,
  ): Promise<any> {
    try {
      // Nota: La creación de buckets requiere permisos de administrador
      // Este método puede necesitar ser implementado usando la API REST de Supabase
      // Por ahora, retornamos un mensaje informativo

      this.logger.log(
        `Intentando crear bucket: ${bucketName} (público: ${isPublic})`,
      );

      // Verificar si el bucket ya existe
      const { data: buckets, error: listError } =
        await this.supabase.storage.listBuckets();

      if (listError) {
        throw new Error(
          `Error al verificar buckets existentes: ${listError.message}`,
        );
      }

      const existingBucket = buckets.find(
        (bucket) => bucket.name === bucketName,
      );
      if (existingBucket) {
        this.logger.log(`Bucket ${bucketName} ya existe`);
        return {
          name: bucketName,
          id: existingBucket.id,
          public: existingBucket.public,
          created_at: existingBucket.created_at,
        };
      }

      // Crear el bucket usando la API REST de Supabase
      const supabaseUrl = this.configService.get<string>('SUPABASE_URL');
      const supabaseKey = this.configService.get<string>('SUPABASE_ANON_KEY');

      if (!supabaseUrl || !supabaseKey) {
        throw new Error(
          'SUPABASE_URL y SUPABASE_ANON_KEY deben estar configurados',
        );
      }

      const response = await fetchWithTimeout(SUPABASE_TIMEOUT_MS)(`${supabaseUrl}/storage/v1/bucket`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${supabaseKey}`,
          'Content-Type': 'application/json',
          apikey: supabaseKey,
        },
        body: JSON.stringify({
          name: bucketName,
          public: isPublic,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(
          `Error al crear bucket: ${errorData.message || response.statusText}`,
        );
      }

      const bucketData = await response.json();
      this.logger.log(`Bucket ${bucketName} creado exitosamente`);

      return bucketData;
    } catch (error) {
      this.logger.error('Error en createBucket:', error);
      throw new Error(`Error al crear bucket: ${error.message}`);
    }
  }

  /**
   * Lista todos los buckets disponibles
   */
  async listBuckets(): Promise<any[]> {
    try {
      const { data: buckets, error } =
        await this.supabase.storage.listBuckets();

      if (error) {
        throw new Error(`Error al listar buckets: ${error.message}`);
      }

      this.logger.log(`${buckets.length} buckets encontrados`);
      return buckets;
    } catch (error) {
      this.logger.error('Error en listBuckets:', error);
      throw new Error(`Error al listar buckets: ${error.message}`);
    }
  }

  /**
   * Crea un bucket usando la service key
   */
  async createBucketWithServiceKey(
    bucketName: string,
    isPublic: boolean = true,
  ): Promise<any> {
    try {
      if (!this.serviceKey) {
        throw new Error('SUPABASE_SERVICE_ROLE_KEY no está configurada');
      }

      const supabaseUrl = this.configService.get<string>('SUPABASE_URL');
      if (!supabaseUrl) {
        throw new Error('SUPABASE_URL no está configurada');
      }

      // Crear el bucket usando la API REST de Supabase con service key
      const response = await fetchWithTimeout(SUPABASE_TIMEOUT_MS)(`${supabaseUrl}/storage/v1/bucket`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.serviceKey}`,
          'Content-Type': 'application/json',
          apikey: this.serviceKey,
        } as HeadersInit,
        body: JSON.stringify({
          name: bucketName,
          public: isPublic,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(
          `Error al crear bucket: ${errorData.message || response.statusText}`,
        );
      }

      const bucketData = await response.json();
      this.logger.log(`Bucket "${bucketName}" creado exitosamente`);
      return bucketData;
    } catch (error) {
      this.logger.error('Error en createBucketWithServiceKey:', error);
      throw new Error(`Error al crear bucket: ${error.message}`);
    }
  }
}
