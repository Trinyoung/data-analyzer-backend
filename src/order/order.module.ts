import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { OrderService } from './order.service';
import { OrderController } from './order.controller';
import { OrderFieldConverterService } from './services/order-field-converter.service';
import { JdOrder, JdOrderSchema } from '../jd-sync/schemas/jd-order.schema';
import {
  ElemeOrder,
  ElemeOrderSchema,
} from '../eleme-sync/schemas/eleme-order.schema';
import {
  MeituanOrder,
  MeituanOrderSchema,
} from '../meituan-sync/schemas/meituan-order.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: JdOrder.name, schema: JdOrderSchema },
      { name: ElemeOrder.name, schema: ElemeOrderSchema },
      { name: MeituanOrder.name, schema: MeituanOrderSchema },
    ]),
  ],
  controllers: [OrderController],
  providers: [OrderService, OrderFieldConverterService],
  exports: [OrderService],
})
export class OrderModule {}
