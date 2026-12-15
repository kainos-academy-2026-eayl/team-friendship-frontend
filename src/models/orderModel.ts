export interface OrderProduct {
  productID: number;
  productName: string;
  productDescription: string;
  productCategory: string;
  productPrice: number;
  productImage: string;
  productStock: number;
}

// Mirrors the backend Prisma `OrderService` model: one product line within an order.
export interface OrderService {
  orderID: number;
  productID: number;
  quantity: number;
  product: OrderProduct;
}

// Only the last four card digits are ever returned by the backend.
export interface OrderPayment {
  paymentReference: string;
  status: string;
  cardLast4: string;
}

export interface Order {
  orderID: number;
  customerID: number;
  dateCreated: Date;
  status: string;
  address: string;
  postcode: string;
  discountCode: string | null;
  discountAmount: number;
  orderServices: OrderService[];
  // Null for orders placed before payment records were introduced.
  payment: OrderPayment | null;
}

export interface OrderItem {
  productID: number;
  quantity: number;
}

export interface DeliveryAddress {
  address: string;
  postcode: string;
}

// The CVV is deliberately excluded: it is only checked by the form and never sent or stored.
export interface CardDetails {
  cardNumber: string;
  expiryDate: string;
}

// Omitting address/postcode makes the backend use the customer's saved home address.
export interface CreateOrderRequest extends Partial<DeliveryAddress> {
  customerID: number;
  payment: CardDetails;
  discountCode?: string;
  orderServices: OrderItem[];
}

export interface CreateOrderOptions {
  deliveryAddress?: DeliveryAddress;
  discountCode?: string;
}

export type OrderFailure = { ok: false; status: number; message: string };

export type OrderResult = { ok: true; order: Order } | OrderFailure;

export type OrdersResult = { ok: true; orders: Order[] } | OrderFailure;
