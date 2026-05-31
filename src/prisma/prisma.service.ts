import { Injectable, OnModuleInit, Logger } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
  private readonly logger = new Logger(PrismaService.name);

  async onModuleInit() {
    const maxRetries = 3;
    const retryDelay = 2000;
    let lastError: any = null;

    this.logger.log('🔄 Conectando a la base de datos...');

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        await this.$connect();
        this.logger.log('✅ Conectado a la base de datos');
        return;
      } catch (error: any) {
        lastError = error;
        if (error?.errorCode === 'P1001' && attempt < maxRetries) {
          await new Promise((resolve) => setTimeout(resolve, retryDelay));
          continue;
        }
      }
    }

    // Si llegamos aquí, todos los intentos fallaron
    if (lastError) {
      this.logger.error('❌ Error de conexión a la base de datos');

      // Información de diagnóstico
      const dbUrl = process.env.DATABASE_URL || '';
      let hostInfo = 'No configurado';

      if (dbUrl) {
        try {
          const url = new URL(dbUrl);
          hostInfo = `${url.hostname}:${url.port || '5432'}`;
        } catch (e) {
          hostInfo = 'Error al parsear URL';
        }
      }

      this.logger.error(`   Host: ${hostInfo}`);
      this.logger.error(`   Error: ${lastError?.message || 'Desconocido'}`);
      this.logger.error(
        `   Código: ${lastError?.errorCode || lastError?.code || 'N/A'}`,
      );
      this.logger.error('');
      this.logger.error('🔍 Posibles causas:');
      this.logger.error(
        '   1. Proyecto de Supabase pausado → Ve a dashboard y reactívalo',
      );
      this.logger.error(
        '   2. URL incorrecta en DATABASE_URL → Verifica tu archivo .env',
      );
      this.logger.error(
        '   3. Problema de red/firewall → Verifica tu conexión',
      );
      this.logger.error(
        '   4. Pooler no disponible → Prueba cambiar a conexión directa',
      );

      throw lastError;
    }
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
