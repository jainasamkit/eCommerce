import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Types } from 'mongoose';
import { OrderStatus, PaymentStatus, type OrderDocument } from '../types/order.types.ts';

const mockFn = () => jest.fn<(...args: any[]) => any>();

const addressRepositoryMock = {
  findAddressByIdAndUserId: mockFn(),
};

const orderRepositoryMock = {
  createOrder: mockFn(),
  findOrderByIdAndUserId: mockFn(),
  findOrdersByUserId: mockFn(),
  updateOrderByIdAndUserId: mockFn(),
};

const productClientMock = {
  getProductById: mockFn(),
};

const producerMock = {
  publishOrderCancelled: mockFn(),
  publishOrderCreated: mockFn(),
};

const envMock = {
  DEFAULT_SHIPPING_FEE: 40,
  DEFAULT_TAX_RATE: 18,
};

jest.unstable_mockModule('../repository/address.repository.ts', () => addressRepositoryMock);
jest.unstable_mockModule('../repository/order.repository.ts', () => orderRepositoryMock);
jest.unstable_mockModule('../clients/product.client.ts', () => productClientMock);
jest.unstable_mockModule('../messaging/producers/order.producer.ts', () => producerMock);
jest.unstable_mockModule('../config/env.ts', () => ({ env: envMock }));

const { cancelOrder, getMyOrders, getOrderById, placeOrder } = await import('./order.service.ts');

const userId = new Types.ObjectId().toString();
const productId = new Types.ObjectId().toString();
const addressId = new Types.ObjectId().toString();
const orderId = new Types.ObjectId().toString();

const makeOrder = (overrides: Partial<OrderDocument> = {}): OrderDocument =>
  ({
    _id: new Types.ObjectId(orderId),
    userId: new Types.ObjectId(userId),
    productId: new Types.ObjectId(productId),
    addressId: new Types.ObjectId(addressId),
    quantity: 2,
    unitPrice: 100,
    subtotal: 200,
    shippingFee: 40,
    tax: 36,
    totalAmount: 276,
    status: OrderStatus.PENDING,
    paymentStatus: PaymentStatus.PENDING,
    paymentMethod: null,
    notes: null,
    placedAt: new Date('2026-01-01T00:00:00.000Z'),
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-02T00:00:00.000Z'),
    ...overrides,
  }) as OrderDocument;

describe('order service', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    envMock.DEFAULT_SHIPPING_FEE = 40;
    envMock.DEFAULT_TAX_RATE = 18;
  });

  describe('placeOrder', () => {
    it('creates an order with calculated totals and publishes an order-created event', async () => {
      addressRepositoryMock.findAddressByIdAndUserId.mockResolvedValue({ _id: addressId });
      productClientMock.getProductById.mockResolvedValue({ price: 99.995, quantity: 5 });
      orderRepositoryMock.createOrder.mockResolvedValue(makeOrder({ unitPrice: 100 }));

      const result = await placeOrder(userId, {
        productId,
        addressId,
        quantity: 2,
        paymentMethod: 'cod',
        notes: 'Ring bell',
      });

      expect(orderRepositoryMock.createOrder).toHaveBeenCalledWith(
        expect.objectContaining({
          quantity: 2,
          unitPrice: 100,
          subtotal: 200,
          shippingFee: 40,
          tax: 36,
          totalAmount: 276,
          status: OrderStatus.PENDING,
          paymentStatus: PaymentStatus.PENDING,
          paymentMethod: 'cod',
          notes: 'Ring bell',
        }),
      );
      expect(producerMock.publishOrderCreated).toHaveBeenCalledWith(
        expect.objectContaining({
          orderId,
          productId,
          quantity: 2,
        }),
      );
      expect(result).toMatchObject({ id: orderId, totalAmount: 276 });
    });

    it('defaults optional payment method and notes to null', async () => {
      addressRepositoryMock.findAddressByIdAndUserId.mockResolvedValue({ _id: addressId });
      productClientMock.getProductById.mockResolvedValue({ price: 100, quantity: 5 });
      orderRepositoryMock.createOrder.mockResolvedValue(makeOrder());

      await placeOrder(userId, { productId, addressId, quantity: 1 });

      expect(orderRepositoryMock.createOrder).toHaveBeenCalledWith(
        expect.objectContaining({ paymentMethod: null, notes: null }),
      );
    });

    it('rejects missing addresses before product lookup', async () => {
      addressRepositoryMock.findAddressByIdAndUserId.mockResolvedValue(null);

      await expect(placeOrder(userId, { productId, addressId, quantity: 1 })).rejects.toMatchObject(
        {
          statusCode: 404,
          message: 'Address not found',
        },
      );
      expect(productClientMock.getProductById).not.toHaveBeenCalled();
      expect(orderRepositoryMock.createOrder).not.toHaveBeenCalled();
    });

    it('rejects insufficient product quantity before creating the order', async () => {
      addressRepositoryMock.findAddressByIdAndUserId.mockResolvedValue({ _id: addressId });
      productClientMock.getProductById.mockResolvedValue({ price: 100, quantity: 0 });

      await expect(placeOrder(userId, { productId, addressId, quantity: 1 })).rejects.toMatchObject(
        {
          statusCode: 400,
          message: 'Insufficient product quantity available',
        },
      );
      expect(orderRepositoryMock.createOrder).not.toHaveBeenCalled();
      expect(producerMock.publishOrderCreated).not.toHaveBeenCalled();
    });

    it('propagates order creation failures without publishing events', async () => {
      addressRepositoryMock.findAddressByIdAndUserId.mockResolvedValue({ _id: addressId });
      productClientMock.getProductById.mockResolvedValue({ price: 100, quantity: 5 });
      orderRepositoryMock.createOrder.mockRejectedValue(new Error('create failed'));

      await expect(placeOrder(userId, { productId, addressId, quantity: 1 })).rejects.toThrow(
        'create failed',
      );
      expect(producerMock.publishOrderCreated).not.toHaveBeenCalled();
    });

    it('propagates order-created publish failures after creating the order', async () => {
      addressRepositoryMock.findAddressByIdAndUserId.mockResolvedValue({ _id: addressId });
      productClientMock.getProductById.mockResolvedValue({ price: 100, quantity: 5 });
      orderRepositoryMock.createOrder.mockResolvedValue(makeOrder());
      producerMock.publishOrderCreated.mockRejectedValue(new Error('publish failed'));

      await expect(placeOrder(userId, { productId, addressId, quantity: 1 })).rejects.toThrow(
        'publish failed',
      );
    });
  });

  describe('getMyOrders', () => {
    it('returns all user orders', async () => {
      orderRepositoryMock.findOrdersByUserId.mockResolvedValue([makeOrder()]);

      const result = await getMyOrders(userId);

      expect(orderRepositoryMock.findOrdersByUserId).toHaveBeenCalledWith(userId);
      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({ id: orderId, productId, addressId });
    });

    it('propagates order list failures', async () => {
      orderRepositoryMock.findOrdersByUserId.mockRejectedValue(new Error('list failed'));

      await expect(getMyOrders(userId)).rejects.toThrow('list failed');
    });
  });

  describe('getOrderById', () => {
    it('returns a single order', async () => {
      orderRepositoryMock.findOrderByIdAndUserId.mockResolvedValue(makeOrder());

      const result = await getOrderById(orderId, userId);

      expect(orderRepositoryMock.findOrderByIdAndUserId).toHaveBeenCalledWith(orderId, userId);
      expect(result.id).toBe(orderId);
    });

    it('rejects missing orders', async () => {
      orderRepositoryMock.findOrderByIdAndUserId.mockResolvedValue(null);

      await expect(getOrderById(orderId, userId)).rejects.toMatchObject({
        statusCode: 404,
        message: 'Order not found',
      });
    });
  });

  describe('cancelOrder', () => {
    it('cancels a pending order without publishing inventory restoration', async () => {
      orderRepositoryMock.findOrderByIdAndUserId.mockResolvedValue(makeOrder());
      orderRepositoryMock.updateOrderByIdAndUserId.mockResolvedValue(
        makeOrder({ status: OrderStatus.CANCELLED }),
      );

      const result = await cancelOrder(orderId, userId);

      expect(orderRepositoryMock.updateOrderByIdAndUserId).toHaveBeenCalledWith(orderId, userId, {
        status: OrderStatus.CANCELLED,
      });
      expect(producerMock.publishOrderCancelled).not.toHaveBeenCalled();
      expect(result.status).toBe(OrderStatus.CANCELLED);
    });

    it('cancels a confirmed order and publishes inventory restoration', async () => {
      orderRepositoryMock.findOrderByIdAndUserId.mockResolvedValue(
        makeOrder({ status: OrderStatus.CONFIRMED }),
      );
      orderRepositoryMock.updateOrderByIdAndUserId.mockResolvedValue(
        makeOrder({ status: OrderStatus.CANCELLED }),
      );

      await cancelOrder(orderId, userId);

      expect(producerMock.publishOrderCancelled).toHaveBeenCalledWith(
        expect.objectContaining({ orderId, productId, quantity: 2 }),
      );
    });

    it.each([OrderStatus.SHIPPED, OrderStatus.DELIVERED, OrderStatus.CANCELLED])(
      'rejects %s orders',
      async (status) => {
        orderRepositoryMock.findOrderByIdAndUserId.mockResolvedValue(makeOrder({ status }));

        await expect(cancelOrder(orderId, userId)).rejects.toMatchObject({
          statusCode: 400,
          message: 'Order cannot be cancelled',
        });
        expect(orderRepositoryMock.updateOrderByIdAndUserId).not.toHaveBeenCalled();
      },
    );

    it('rejects missing orders', async () => {
      orderRepositoryMock.findOrderByIdAndUserId.mockResolvedValue(null);

      await expect(cancelOrder(orderId, userId)).rejects.toMatchObject({
        statusCode: 404,
        message: 'Order not found',
      });
    });

    it('propagates cancellation update misses as not found', async () => {
      orderRepositoryMock.findOrderByIdAndUserId.mockResolvedValue(makeOrder());
      orderRepositoryMock.updateOrderByIdAndUserId.mockResolvedValue(null);

      await expect(cancelOrder(orderId, userId)).rejects.toMatchObject({
        statusCode: 404,
        message: 'Order not found',
      });
    });
  });
});
