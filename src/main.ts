// OpenTelemetry primero: así instrumenta http, express, Nest y Prisma desde que se cargan
import './tracing';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';
import { RedisIoAdapter } from './apis/socket/redis-io.adapter';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { apiReference } from '@scalar/nestjs-api-reference';
import { Request, Response } from 'express';
import { createCompressionMiddleware } from './common/http/compression.middleware';
import { requestTimingMiddleware } from './common/http/request-timing.middleware';
import {
  buildCdnRewriter,
  CdnUrlInterceptor,
} from './common/cdn/cdn-url.interceptor';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    bodyParser: true,
  });

  // Socket.IO compartido entre las copias del servidor (PM2 en clúster) cuando hay Redis
  const redisIoAdapter = new RedisIoAdapter(app);
  await redisIoAdapter.connectToRedis(process.env.REDIS_URL);
  app.useWebSocketAdapter(redisIoAdapter);

  // Configurar límite de tamaño del payload (10MB)
  app.use(require('express').json({ limit: '10mb' }));
  app.use(require('express').urlencoded({ limit: '10mb', extended: true }));

  // Configurar validación global
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
      exceptionFactory: (errors) => {
        const messages = errors.map((error) => {
          return Object.values(error.constraints || {}).join(', ');
        });
        return new ValidationPipe().createExceptionFactory()(errors);
      },
    }),
  );

  // Habilitar CORS
  app.enableCors();

  // Tiempo de cada petición (cabecera Server-Timing) y aviso en el log de las lentas
  app.use(requestTimingMiddleware);

  // Respuestas comprimidas con Brotli (o Gzip si el cliente no lo acepta): JSON 70-90% más ligero
  app.use(createCompressionMiddleware(1024));

  // Imágenes desde la CDN: con CDN_PUBLIC_URL las URLs de Supabase Storage salen apuntando a la CDN
  const cdnRewrite = buildCdnRewriter(
    process.env.SUPABASE_URL,
    process.env.CDN_PUBLIC_URL,
  );
  if (cdnRewrite) {
    app.useGlobalInterceptors(new CdnUrlInterceptor(cdnRewrite));
    console.log(`🌐 Imágenes servidas desde CDN: ${process.env.CDN_PUBLIC_URL}`);
  }

  // Configurar Swagger
  const config = new DocumentBuilder()
    .setTitle('ProServicios API')
    .setDescription('API para el sistema de servicios profesionales')
    .setVersion('1.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, config);

  // Configurar Swagger UI como alternativa
  SwaggerModule.setup('swagger', app, document);

  // Servir el JSON de Swagger para Scalar
  app.use('/swagger-json', (req: Request, res: Response) => {
    res.json(document);
  });

  // Configurar Scalar con la documentación generada automáticamente
  app.use(
    '/docs',
    apiReference({
      spec: {
        url: '/swagger-json',
      },
      theme: 'purple',
      layout: 'modern',
      configuration: {
        theme: 'purple',
        layout: 'modern',
        showSidebar: true,
        hideDownloadButton: false,
        hideSearch: false,
        hideInfo: false,
        hideServers: false,
        hideModels: false,
        hideFooter: false,
        hideThemeToggle: false,
        hideSpecUrl: false,
        hideDefaultLanguage: false,
        hideTryIt: false,
        hideAuthentication: false,
        hideCurl: false,
      },
    }),
  );

  await app.listen(process.env.PORT ?? 3000);
  console.log(
    `🚀 Aplicación ejecutándose en: http://localhost:${process.env.PORT ?? 3000}`,
  );
  console.log(
    `📚 Documentación Scalar (raíz): http://localhost:${process.env.PORT ?? 3000}/`,
  );
  console.log(
    `📚 Documentación Scalar (directa): http://localhost:${process.env.PORT ?? 3000}/docs`,
  );
  console.log(
    `📖 Documentación Swagger: http://localhost:${process.env.PORT ?? 3000}/swagger`,
  );
}
bootstrap();
