/**
 * OpenTelemetry: rastrea cada petición (HTTP → Nest → Prisma/Postgres → APIs externas) para ver
 * exactamente qué parte de una petición lenta tarda.
 *
 * Se activa solo si:
 *   1. Están instalados los paquetes (npm install ya los trae en package.json), y
 *   2. Existe OTEL_EXPORTER_OTLP_ENDPOINT (p. ej. Grafana Cloud, Honeycomb, SigNoz, Jaeger o New Relic).
 * Variables útiles: OTEL_SERVICE_NAME, OTEL_EXPORTER_OTLP_HEADERS (API key del proveedor).
 * Sin eso no hace nada y el servidor arranca igual.
 *
 * IMPORTANTE: debe importarse antes que todo lo demás (primera línea de main.ts).
 */
import { Logger } from '@nestjs/common';

const logger = new Logger('Tracing');

function startTracing() {
  if (!process.env.OTEL_EXPORTER_OTLP_ENDPOINT || process.env.OTEL_SDK_DISABLED === 'true') return;
  try {
    /* eslint-disable @typescript-eslint/no-require-imports */
    const { NodeSDK } = require('@opentelemetry/sdk-node');
    const { getNodeAutoInstrumentations } = require('@opentelemetry/auto-instrumentations-node');
    const { OTLPTraceExporter } = require('@opentelemetry/exporter-trace-otlp-http');
    const instrumentations: any[] = [
      getNodeAutoInstrumentations({
        // El sistema de archivos genera mucho ruido y no aporta para la latencia de la API
        '@opentelemetry/instrumentation-fs': { enabled: false },
      }),
    ];
    try {
      // Cada consulta de Prisma como un tramo propio (cuánto tarda en Postgres)
      const { PrismaInstrumentation } = require('@prisma/instrumentation');
      instrumentations.push(new PrismaInstrumentation());
    } catch {
      logger.warn('@prisma/instrumentation no instalado: no se verán las consultas a la base');
    }
    /* eslint-enable @typescript-eslint/no-require-imports */

    const sdk = new NodeSDK({
      serviceName: process.env.OTEL_SERVICE_NAME || 'fixora-app-backend',
      traceExporter: new OTLPTraceExporter(),
      instrumentations,
    });
    sdk.start();
    logger.log(`OpenTelemetry activo → ${process.env.OTEL_EXPORTER_OTLP_ENDPOINT}`);

    const shutdown = () => {
      sdk
        .shutdown()
        .catch(() => undefined)
        .finally(() => process.exit(0));
    };
    process.once('SIGTERM', shutdown);
    process.once('SIGINT', shutdown);
  } catch (error) {
    logger.warn(`OpenTelemetry no se pudo iniciar (¿faltan paquetes? npm install): ${(error as Error).message}`);
  }
}

startTracing();
