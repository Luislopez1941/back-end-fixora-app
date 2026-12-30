import { PrismaClient } from '@prisma/client';
import { createClient } from '@supabase/supabase-js';

const prisma = new PrismaClient();

// Configurar Supabase
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseAnonKey = process.env.SUPABASE_ANON_KEY;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceKey) {
  console.error(
    '❌ SUPABASE_URL, SUPABASE_ANON_KEY y SUPABASE_SERVICE_ROLE_KEY deben estar configurados en el .env',
  );
  process.exit(1);
}

// Usar service key para crear buckets (tiene permisos de administrador)
const supabase = createClient(supabaseUrl, supabaseServiceKey);

function extractSupabaseHost(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

function logSupabaseConnectionHelp(error: unknown) {
  const host = extractSupabaseHost(supabaseUrl || '');
  const err = error as any;
  const cause = err?.originalError?.cause;

  console.error('🔎 Diagnóstico Supabase Storage');
  console.error(`   - SUPABASE_URL: ${supabaseUrl || '(vacía/no definida)'}`);
  console.error(`   - Host detectado: ${host}`);

  if (cause?.code === 'ENOTFOUND') {
    console.error(
      `   - Error DNS (ENOTFOUND): no se pudo resolver "${cause.hostname}"`,
    );
    console.error(
      '   - Revisa que SUPABASE_URL sea correcto y que tengas conexión a internet/DNS',
    );
    return;
  }

  if (cause?.code) {
    console.error(`   - Código de red: ${cause.code}`);
  }
}

async function createSupabaseBuckets() {
  try {
    console.log('🪣 Creando buckets de Supabase Storage...');

    // Verificar buckets existentes
    const { data: buckets, error: listError } =
      await supabase.storage.listBuckets();

    if (listError) {
      console.error('❌ Error al verificar buckets existentes:', listError);
      logSupabaseConnectionHelp(listError);
      return;
    }

    // Definir los buckets que necesitamos crear
    const bucketsToCreate = [
      { name: 'profile-photos', description: 'Fotos de perfil de usuarios' },
      {
        name: 'background-images',
        description: 'Imágenes de fondo de usuarios',
      },
      { name: 'work-photos', description: 'Fotos de trabajos realizados' },
      {
        name: 'job-proposals',
        description: 'Imágenes de propuestas de trabajo',
      },
      {
        name: 'catalog-item-images',
        description: 'Imágenes de ítems del catálogo (principal y galería)',
      },
      { name: 'company-photos', description: 'Fotos de perfil de empresas' },
      { name: 'branch-photos', description: 'Fotos de perfil de sucursales' },
    ];

    for (const bucketConfig of bucketsToCreate) {
      const existingBucket = buckets.find(
        (bucket) => bucket.name === bucketConfig.name,
      );

      if (existingBucket) {
        console.log(`✅ Bucket "${bucketConfig.name}" ya existe`);
        continue;
      }

      // Crear el bucket usando la API REST de Supabase con service key
      const response = await fetch(`${supabaseUrl}/storage/v1/bucket`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${supabaseServiceKey}`,
          'Content-Type': 'application/json',
          apikey: supabaseServiceKey,
        } as HeadersInit,
        body: JSON.stringify({
          name: bucketConfig.name,
          public: true,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        console.error(
          `❌ Error al crear bucket "${bucketConfig.name}":`,
          errorData.message || response.statusText,
        );
        continue;
      }

      const bucketData = await response.json();
      console.log(`✅ Bucket "${bucketConfig.name}" creado exitosamente`);
      console.log(`   - Descripción: ${bucketConfig.description}`);
      console.log(`   - ID: ${bucketData.id}`);
      console.log(`   - Público: ${bucketData.public}`);
    }
  } catch (error) {
    console.error('❌ Error al crear buckets:', error);
    logSupabaseConnectionHelp(error);
  }
}

async function seedDatabase() {
  try {
    console.log('🚀 Iniciando proceso de seeding con Google Maps...');

    // Crear buckets de Supabase primero
    await createSupabaseBuckets();

    // Lista de profesiones
    const profesiones = [
      'Albañil',
      'Plomero',
      'Electricista',
      'Carpintero',
      'Pintor',
      'Jardinero',
      'Mecánico',
      'Cerrajero',
      'Soldador',
      'Técnico en Aires Acondicionados',
      'Limpieza del Hogar',
      'Cocinero(a)',
      'Sastre/Costurero(a)',
      'Peluquero(a)',
      'Masajista',
      'Técnico en Computación',
      'Fotógrafo',
      'Diseñador Gráfico',
      'Profesor Particular',
      'Entrenador Personal',
      'Manicurista',
      'Lashista',
      'Estilista',
      'Maquillista',
      'Peluquero',
      'Masajista',
      'Esteticista',
      'Nutricionista',
      'Psicólogo',
      'Entrenador Personal',
      'Manejista',
      'Barbero',
    ];

    // Insertar profesiones
    for (const profesion of profesiones) {
      await prisma.profession.upsert({
        where: { name: profesion },
        update: {},
        create: { name: profesion },
      });
      console.log(`Profesión creada: ${profesion}`);
    }

    const currencies = [
      { code: 'MXN', label: 'Peso mexicano' },
      { code: 'USD', label: 'Dolar americano' },
      { code: 'EUR', label: 'Euro' },
      { code: 'CAD', label: 'Dolar canadiense' },
    ];

    const paymentMethods = [
      { key: 'cash', name: 'Efectivo', description: 'Pago en efectivo' },
      {
        key: 'transfer',
        name: 'Transferencia',
        description: 'Pago por transferencia',
      },
      { key: 'card', name: 'Tarjeta', description: 'Pago con tarjeta' },
    ];

    const paymentMethodTypes = paymentMethods.flatMap((method) =>
      currencies.map((currency) => ({
        code: `${method.key}_${currency.code}`.toLowerCase(),
        name: `${method.name} - ${currency.label} (${currency.code})`,
        description: `${method.description} en ${currency.label} (${currency.code}).`,
      })),
    );

    for (const paymentMethod of paymentMethodTypes) {
      await prisma.paymentMethodType.upsert({
        where: { code: paymentMethod.code },
        update: {
          name: paymentMethod.name,
          description: paymentMethod.description,
          is_active: true,
          is_global_visible: true,
          user_id: null,
          company_id: null,
          branch_id: null,
        },
        create: {
          code: paymentMethod.code,
          name: paymentMethod.name,
          description: paymentMethod.description,
          is_active: true,
          is_global_visible: true,
          user_id: null,
          company_id: null,
          branch_id: null,
        },
      });
      console.log(`Tipo de pago creado: ${paymentMethod.name}`);
    }

    // No crear usuarios - solo profesiones

    // Crear categorías globales de catálogo
    const catalogCategories = [
      {
        name: 'Servicios',
        slug: 'servicios',
        description: 'Categoría principal para todos los servicios',
        parent_id: null,
        level: 0,
        sort_order: 0,
        is_active: true,
        is_global: true,
        user_id: null,
        company_id: null,
        branch_id: null,
      },
      {
        name: 'Artículos',
        slug: 'articulos',
        description: 'Categoría principal para todos los artículos/productos',
        parent_id: null,
        level: 0,
        sort_order: 1,
        is_active: true,
        is_global: true,
        user_id: null,
        company_id: null,
        branch_id: null,
      },
    ];

    for (const category of catalogCategories) {
      const existing = await prisma.catalogCategory.findFirst({
        where: {
          slug: category.slug,
          user_id: category.user_id,
          company_id: category.company_id,
          branch_id: category.branch_id,
        },
      });

      if (!existing) {
        await prisma.catalogCategory.create({
          data: category,
        });
        console.log(`Categoría global creada: ${category.name}`);
      } else {
        console.log(`Categoría global ya existe: ${category.name}`);
      }
    }

    console.log('🎉 ¡Base de datos poblada exitosamente!');
    console.log('📊 Resumen:');
    console.log(`   - ${profesiones.length} profesiones creadas`);
    console.log(
      `   - ${paymentMethodTypes.length} tipos de pago generales creados`,
    );
    console.log(`   - ${catalogCategories.length} categorías globales creadas`);
    console.log('   - 0 usuarios creados');
    console.log('   - Ubicaciones configuradas con Google Maps');
  } catch (error) {
    console.error('❌ Error al poblar la base de datos:', error);
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

// Ejecutar el seeder
seedDatabase().catch((e) => {
  console.error(e);
  process.exit(1);
});
