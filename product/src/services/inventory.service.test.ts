import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockFn = () => jest.fn<(...args: any[]) => any>();

const repositoryMock = {
  decrementProductQuantity: mockFn(),
  findProductById: mockFn(),
  incrementProductQuantity: mockFn(),
};

const producerMock = {
  publishInventoryRejected: mockFn(),
  publishInventoryReserved: mockFn(),
};

jest.unstable_mockModule('../repository/product.repository.ts', () => repositoryMock);
jest.unstable_mockModule('../messaging/producers/inventory.producer.ts', () => producerMock);

const { handleOrderCancelled, handleOrderCreated } = await import('./inventory.service.ts');

const createdEvent = {
  eventId: 'event-1',
  orderId: 'order-1',
  productId: 'product-1',
  quantity: 2,
};

describe('inventory service', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  describe('handleOrderCreated', () => {
    it('rejects inventory when the product does not exist', async () => {
      repositoryMock.findProductById.mockResolvedValue(null);

      await handleOrderCreated(createdEvent);

      expect(repositoryMock.decrementProductQuantity).not.toHaveBeenCalled();
      expect(producerMock.publishInventoryRejected).toHaveBeenCalledWith({
        ...createdEvent,
        reason: 'Product not found',
      });
      expect(producerMock.publishInventoryReserved).not.toHaveBeenCalled();
    });

    it('rejects inventory when decrement fails due to insufficient quantity', async () => {
      repositoryMock.findProductById.mockResolvedValue({ _id: 'product-1', quantity: 1 });
      repositoryMock.decrementProductQuantity.mockResolvedValue(null);

      await handleOrderCreated(createdEvent);

      expect(repositoryMock.decrementProductQuantity).toHaveBeenCalledWith('product-1', 2);
      expect(producerMock.publishInventoryRejected).toHaveBeenCalledWith({
        ...createdEvent,
        reason: 'Insufficient product quantity available',
      });
    });

    it('reserves inventory when decrement succeeds', async () => {
      repositoryMock.findProductById.mockResolvedValue({ _id: 'product-1', quantity: 5 });
      repositoryMock.decrementProductQuantity.mockResolvedValue({ quantity: 3 });

      await handleOrderCreated(createdEvent);

      expect(producerMock.publishInventoryReserved).toHaveBeenCalledWith({
        ...createdEvent,
        remainingQuantity: 3,
      });
      expect(producerMock.publishInventoryRejected).not.toHaveBeenCalled();
    });

    it('propagates product lookup failures', async () => {
      repositoryMock.findProductById.mockRejectedValue(new Error('lookup failed'));

      await expect(handleOrderCreated(createdEvent)).rejects.toThrow('lookup failed');
    });

    it('propagates rejection publish failures', async () => {
      repositoryMock.findProductById.mockResolvedValue(null);
      producerMock.publishInventoryRejected.mockRejectedValue(new Error('publish failed'));

      await expect(handleOrderCreated(createdEvent)).rejects.toThrow('publish failed');
    });
  });

  describe('handleOrderCancelled', () => {
    it('restores product quantity', async () => {
      await handleOrderCancelled(createdEvent);

      expect(repositoryMock.incrementProductQuantity).toHaveBeenCalledWith('product-1', 2);
    });

    it('propagates quantity restore failures', async () => {
      repositoryMock.incrementProductQuantity.mockRejectedValue(new Error('restore failed'));

      await expect(handleOrderCancelled(createdEvent)).rejects.toThrow('restore failed');
    });
  });
});
