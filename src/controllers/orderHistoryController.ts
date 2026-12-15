import { type Request, type Response, Router } from 'express';
import { z } from 'zod';
import {
  getOrderHistory,
  type OrderHistoryItem,
} from '../services/orderHistoryService';
import { maskCardNumber } from '../utils/card';
import orderHistoryPage from '../views/pages/order_history/order_history';
import { backendUrl } from './sessionController';

const router = Router();

const placedOrderSchema = z.coerce.number().int().positive();

function cardDisplay(cardLast4: unknown) {
  return typeof cardLast4 === 'string' && /^\d{4}$/.test(cardLast4)
    ? { cardLast4, maskedCardNumber: maskCardNumber(cardLast4) }
    : { cardLast4: null, maskedCardNumber: null };
}

function groupByOrder(items: OrderHistoryItem[]) {
  const orders = new Map<
    number,
    {
      orderId: number;
      date: string;
      status: string;
      paymentReference: string | null;
      cardLast4: string | null;
      maskedCardNumber: string | null;
      items: { product: string; quantity: number }[];
    }
  >();

  for (const item of items) {
    const order = orders.get(item.orderId) ?? {
      orderId: item.orderId,
      date: item.date,
      status: item.status,
      paymentReference: item.paymentReference ?? null,
      ...cardDisplay(item.cardLast4),
      items: [],
    };
    order.items.push({ product: item.product, quantity: item.quantity });
    orders.set(item.orderId, order);
  }

  return [...orders.values()];
}

router.get('/', async (req: Request, res: Response) => {
  const customerID = res.locals.customerId;
  const placed = placedOrderSchema.safeParse(req.query.placed);
  const placedOrderId = placed.success ? placed.data : undefined;

  if (!customerID) {
    res.redirect('/login');
    return;
  }

  const result = await getOrderHistory(
    backendUrl(),
    res.locals.accessToken,
    customerID,
  );

  if (!result.ok) {
    res.render('order_history/order_history', {
      page: {
        ...orderHistoryPage,
        orders: [],
      },
      error: result.message,
      placedOrderId,
    });
    return;
  }

  res.render('order_history/order_history', {
    page: {
      ...orderHistoryPage,
      orders: groupByOrder(result.orders),
    },
    placedOrderId,
  });
});

export default router;
