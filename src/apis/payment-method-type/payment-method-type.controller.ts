import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  ParseIntPipe,
  Query,
} from '@nestjs/common';
import { PaymentMethodTypeService } from './payment-method-type.service';
import { CreatePaymentMethodTypeDto } from './dto/create-payment-method-type.dto';
import { UpdatePaymentMethodTypeDto } from './dto/update-payment-method-type.dto';

@Controller('payment-method-type')
export class PaymentMethodTypeController {
  constructor(
    private readonly paymentMethodTypeService: PaymentMethodTypeService,
  ) {}

  @Post('create')
  create(@Body() createPaymentMethodTypeDto: CreatePaymentMethodTypeDto) {
    return this.paymentMethodTypeService.create(createPaymentMethodTypeDto);
  }

  @Get('get/:type/:id')
  getTypesByTypeAndId(
    @Param('type') type: string,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.paymentMethodTypeService.getTypesByTypeAndId(type, id);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.paymentMethodTypeService.findOne(+id);
  }

  @Patch('update/:id')
  update(
    @Param('id') id: string,
    @Body() updatePaymentMethodTypeDto: UpdatePaymentMethodTypeDto,
    @Query('type') type?: string,
    @Query('scope_id') scopeId?: string,
  ) {
    return this.paymentMethodTypeService.update(
      +id,
      updatePaymentMethodTypeDto,
      type,
      scopeId ? Number(scopeId) : undefined,
    );
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.paymentMethodTypeService.remove(+id);
  }
}
