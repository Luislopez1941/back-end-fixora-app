import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './apis/auth/auth.module';
import { UserModule } from './apis/user/user.module';
import { ProfessionModule } from './apis/profession/profession.module';
import { MessagesModule } from './apis/messages/messages.module';
import { SearchModule } from './apis/search/search.module';
import { PrismaModule } from './prisma/prisma.module';
import { GoogleMapsModule } from './apis/google-maps/google-maps.module';
import { ValidationModule } from './apis/validation/validation.module';
import { StorageModule } from './apis/storage/storage.module';
import { SocketModule } from './apis/socket/socket.module';
import { JobProposalModule } from './apis/job-proposal/job-proposal.module';
import { ReviewUserModule } from './apis/review-user/review-user.module';
import { JobModule } from './apis/job/job.module';
import { ReservationModule } from './apis/reservation/reservation.module';
import { NotificationModule } from './apis/notification/notification.module';
import { IndustryTemplateModule } from './apis/industry-template/industry-template.module';
import { CatalogCategoryModule } from './apis/catalog-category/catalog-category.module';
import { CompanyModule } from './apis/company/company.module';
import { CompanyBranchModule } from './apis/company-branch/company-branch.module';
import { CatalogItemModule } from './apis/catalog-item/catalog-item.module';
import { PersonnelModule } from './apis/personnel/personnel.module';
import { PaymentMethodTypeModule } from './apis/payment-method-type/payment-method-type.module';
import { DasboardModule } from './apis/dasboard/dasboard.module';
import { SaleModule } from './apis/sale/sale.module';
import { DashboardModule } from './apis/fixora-worker/dashboard/dashboard.module';
import { IncomeModule } from './apis/fixora-worker/income/income.module';
import { WorkExtraItemModule } from './apis/work-extra-item/work-extra-item.module';
import { ErpIntegrationModule } from './apis/erp-integration/erp-integration.module';
import { LoyaltyProgramModule } from './apis/loyalty-program/loyalty-program.module';
import { WalletModule } from './apis/wallet/wallet.module';
import { PromotionsModule } from './apis/promotions/promotions.module';
import { SyncOutboxModule } from './apis/sync-outbox/sync-outbox.module';
import { CoreModule } from './common/core.module';

import { MarketplaceModule } from './apis/marketplace/marketplace.module';
import { InventoryModule } from './apis/inventory/inventory.module';
import { CustomerOrdersModule } from './apis/customer-orders/customer-orders.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    CoreModule,
    PrismaModule,
    AuthModule,
    UserModule,
    ProfessionModule,
    MessagesModule,
    GoogleMapsModule,
    SearchModule,
    ValidationModule,
    StorageModule,
    SocketModule,
    JobProposalModule,
    ReviewUserModule,
    JobModule,
    ReservationModule,
    NotificationModule,
    IndustryTemplateModule,
    CatalogCategoryModule,
    CompanyModule,
    CompanyBranchModule,
    CatalogItemModule,
    PersonnelModule,
    PaymentMethodTypeModule,
    DasboardModule,
    SaleModule,
    DashboardModule,
    IncomeModule,
    WorkExtraItemModule,
    ErpIntegrationModule,
    LoyaltyProgramModule,
    WalletModule,
    PromotionsModule,
    SyncOutboxModule,
    MarketplaceModule,
    InventoryModule,
    CustomerOrdersModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
