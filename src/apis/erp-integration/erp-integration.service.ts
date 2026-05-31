import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class ErpIntegrationService {
  private readonly logger = new Logger(ErpIntegrationService.name);
  private readonly erpBaseUrl: string;
  private readonly erpApiKey: string;

  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    this.erpBaseUrl = this.configService.get<string>('ERP_BASE_URL') ?? '';
    this.erpApiKey = this.configService.get<string>('ERP_INTEGRATION_KEY') ?? '';
  }

  async syncCatalogFromErp(companyId: number, branchId?: number): Promise<{
    itemsCreated: number;
    itemsUpdated: number;
    categoriesCreated: number;
    categoriesUpdated: number;
  }> {
    if (!this.erpBaseUrl || !this.erpApiKey) {
      throw new Error('ERP integration not configured');
    }

    const result = {
      itemsCreated: 0,
      itemsUpdated: 0,
      categoriesCreated: 0,
      categoriesUpdated: 0,
    };

    // 1. Sync categories first
    const categories = await this.fetchErpCategories(companyId, branchId);
    for (const cat of categories) {
      const existing = await this.prisma.catalogCategory.findFirst({
        where: { erp_category_id: cat.id },
      });

      if (existing) {
        await this.prisma.catalogCategory.update({
          where: { id: existing.id },
          data: {
            name: cat.title ?? existing.name,
            description: cat.description,
            image_url: cat.image,
            level: cat.level,
            is_erp_synced: true,
            erp_synced_at: new Date(),
          },
        });
        result.categoriesUpdated++;
      } else {
        // Find parent mapping if exists
        const parentCategory = cat.parentId
          ? await this.prisma.catalogCategory.findFirst({
              where: { erp_category_id: cat.parentId },
            })
          : null;

        await this.prisma.catalogCategory.create({
          data: {
            name: cat.title,
            slug: `erp-${cat.id}-${cat.title.toLowerCase().replace(/\s+/g, '-')}`,
            description: cat.description,
            image_url: cat.image,
            parent_id: parentCategory?.id ?? null,
            level: cat.level,
            company_id: companyId,
            branch_id: branchId ?? null,
            erp_category_id: cat.id,
            erp_company_id: companyId,
            erp_branch_id: branchId ?? null,
            is_erp_synced: true,
            erp_synced_at: new Date(),
          },
        });
        result.categoriesCreated++;
      }
    }

    // 2. Sync items
    const items = await this.fetchErpItems(companyId, branchId);
    for (const item of items) {
      const existing = await this.prisma.catalogItem.findFirst({
        where: { erp_item_id: item.erpItemId },
      });

      // Map ERP category to app category
      const appCategory = item.erpCategoryId
        ? await this.prisma.catalogCategory.findFirst({
            where: { erp_category_id: item.erpCategoryId },
          })
        : null;

      const itemType = item.type === 'SERVICE' ? 'service' : 'article';

      if (existing) {
        await this.prisma.catalogItem.update({
          where: { id: existing.id },
          data: {
            title: item.name,
            description: item.description,
            main_image_url: item.images?.[0] ?? null,
            gallery_images: item.images ?? [],
            base_price: item.priceRanges?.[0]?.price ?? null,
            item_type: itemType,
            category_id: appCategory?.id ?? existing.category_id,
            is_erp_synced: true,
            erp_synced_at: new Date(),
            erp_company_id: item.erpCompanyId,
            erp_branch_id: item.erpBranchId,
          },
        });
        result.itemsUpdated++;
      } else {
        // Find or create a user for this company
        const companyUser = await this.prisma.user.findFirst({
          where: { id: companyId },
        });

        const userId = companyUser?.id ?? 1; // fallback

        await this.prisma.catalogItem.create({
          data: {
            user_id: userId,
            company_id: companyId,
            branch_id: branchId ?? null,
            title: item.name,
            description: item.description,
            item_type: itemType,
            category_id: appCategory?.id ?? 1, // fallback
            main_image_url: item.images?.[0] ?? null,
            gallery_images: item.images ?? [],
            base_price: item.priceRanges?.[0]?.price ?? null,
            currency: 'MXN',
            is_active: true,
            erp_item_id: item.erpItemId,
            erp_company_id: item.erpCompanyId,
            erp_branch_id: item.erpBranchId,
            erp_category_id: item.erpCategoryId,
            is_erp_synced: true,
            erp_synced_at: new Date(),
          },
        });
        result.itemsCreated++;
      }
    }

    return result;
  }

  private async fetchErpItems(companyId: number, branchId?: number): Promise<any[]> {
    const url = `${this.erpBaseUrl}/integration/items/${companyId}${branchId ? `?branchId=${branchId}` : ''}`;
    const response = await axios.get(url, {
      headers: { 'x-integration-key': this.erpApiKey },
    });
    return response.data ?? [];
  }

  private async fetchErpCategories(companyId: number, branchId?: number): Promise<any[]> {
    const url = `${this.erpBaseUrl}/integration/categories/${companyId}${branchId ? `?branchId=${branchId}` : ''}`;
    const response = await axios.get(url, {
      headers: { 'x-integration-key': this.erpApiKey },
    });
    return response.data ?? [];
  }

  // NUEVO: Empujar catálogo de la app al ERP (cuando usuario escala)
  async pushCatalogToErp(companyId: number): Promise<{
    categoriesSent: number;
    itemsSent: number;
    erpCategoriesCreated: number;
    erpItemsCreated: number;
  }> {
    if (!this.erpBaseUrl || !this.erpApiKey) {
      throw new Error('ERP integration not configured');
    }

    // 1. Recoger categorías de la app que NO están sincronizadas con ERP
    const categories = await this.prisma.catalogCategory.findMany({
      where: {
        company_id: companyId,
        is_erp_synced: false,
      },
      select: {
        id: true,
        name: true,
        description: true,
        image_url: true,
        level: true,
        parent_id: true,
      },
    });

    // 2. Recoger items de la app que NO están sincronizados con ERP
    const items = await this.prisma.catalogItem.findMany({
      where: {
        company_id: companyId,
        is_erp_synced: false,
      },
      select: {
        id: true,
        title: true,
        description: true,
        item_type: true,
        category_id: true,
        main_image_url: true,
        gallery_images: true,
        base_price: true,
      },
    });

    // 3. Mapear category IDs de app a índices para enviar al ERP
    const categoryIndexMap = new Map<number, number>();
    const categoriesPayload = categories.map((cat, idx) => {
      categoryIndexMap.set(cat.id, idx);
      return {
        title: cat.name,
        description: cat.description ?? undefined,
        image: cat.image_url ?? undefined,
        level: cat.level,
        parentId: cat.parent_id ?? undefined,
      };
    });

    // 4. Mapear items con categoryIndex
    const itemsPayload = items.map((item) => {
      const categoryIdx = item.category_id ? categoryIndexMap.get(item.category_id) : undefined;
      return {
        name: item.title,
        description: item.description ?? undefined,
        type: item.item_type === 'service' ? 'SERVICE' : 'ARTICLE',
        categoryId: categoryIdx,
        images: item.gallery_images ?? (item.main_image_url ? [item.main_image_url] : []),
      };
    });

    // 5. Enviar al ERP
    const url = `${this.erpBaseUrl}/integration/import-catalog/${companyId}`;
    const response = await axios.post(url, {
      categories: categoriesPayload,
      items: itemsPayload,
    }, {
      headers: { 'x-integration-key': this.erpApiKey },
    });

    const erpResult = response.data as {
      categoriesCreated: number;
      itemsCreated: number;
    };

    // 6. Marcar items y categorías de la app como sincronizados
    if (categories.length > 0) {
      await this.prisma.catalogCategory.updateMany({
        where: {
          id: { in: categories.map((c) => c.id) },
        },
        data: {
          is_erp_synced: true,
          erp_synced_at: new Date(),
          erp_company_id: companyId,
        },
      });
    }

    if (items.length > 0) {
      await this.prisma.catalogItem.updateMany({
        where: {
          id: { in: items.map((i) => i.id) },
        },
        data: {
          is_erp_synced: true,
          erp_synced_at: new Date(),
          erp_company_id: companyId,
        },
      });
    }

    return {
      categoriesSent: categories.length,
      itemsSent: items.length,
      erpCategoriesCreated: erpResult.categoriesCreated,
      erpItemsCreated: erpResult.itemsCreated,
    };
  }
}
