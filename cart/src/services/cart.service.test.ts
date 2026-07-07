import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Types } from 'mongoose';
import type { CartDocument } from '../types/cart.types.ts';

const mockFn = () => jest.fn<(...args: any[]) => any>();

const productClientMock = {
  getProductById: mockFn(),
};

const repositoryMock = {
  clearCartItems: mockFn(),
  createEmptyCart: mockFn(),
  findCartByUserId: mockFn(),
  removeCartItem: mockFn(),
  setCartItemQuantity: mockFn(),
  upsertCartItem: mockFn(),
};

jest.unstable_mockModule('../clients/product.client.ts', () => productClientMock);
jest.unstable_mockModule('../repository/cart.repository.ts', () => repositoryMock);

const { addItemToCart, clearCart, getMyCart, removeItemFromCart, updateCartItem } = await import(
  './cart.service.ts'
);

const userId = new Types.ObjectId().toString();
const productId = new Types.ObjectId().toString();

const makeCart = (overrides: Partial<CartDocument> = {}): CartDocument =>
  ({
    _id: new Types.ObjectId(),
    userId: new Types.ObjectId(userId),
    items: [
      {
        productId: new Types.ObjectId(productId),
        quantity: 2,
        unitPrice: 10.125,
      },
    ],
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-02T00:00:00.000Z'),
    ...overrides,
  }) as CartDocument;

describe('cart service', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  describe('getMyCart', () => {
    it('returns an existing cart with calculated totals', async () => {
      repositoryMock.findCartByUserId.mockResolvedValue(makeCart());

      const result = await getMyCart(userId);

      expect(repositoryMock.findCartByUserId).toHaveBeenCalledWith(userId);
      expect(repositoryMock.createEmptyCart).not.toHaveBeenCalled();
      expect(result.items[0]).toMatchObject({
        productId,
        quantity: 2,
        unitPrice: 10.125,
        subtotal: 20.25,
      });
      expect(result.totalItems).toBe(2);
      expect(result.totalAmount).toBe(20.25);
    });

    it('creates an empty cart when no cart exists', async () => {
      const emptyCart = makeCart({ items: [] });
      repositoryMock.findCartByUserId.mockResolvedValue(null);
      repositoryMock.createEmptyCart.mockResolvedValue(emptyCart);

      const result = await getMyCart(userId);

      expect(repositoryMock.createEmptyCart).toHaveBeenCalledWith(userId);
      expect(result.items).toEqual([]);
      expect(result.totalItems).toBe(0);
      expect(result.totalAmount).toBe(0);
    });

    it('propagates cart lookup failures', async () => {
      repositoryMock.findCartByUserId.mockRejectedValue(new Error('lookup failed'));

      await expect(getMyCart(userId)).rejects.toThrow('lookup failed');
      expect(repositoryMock.createEmptyCart).not.toHaveBeenCalled();
    });

    it('propagates empty cart creation failures', async () => {
      repositoryMock.findCartByUserId.mockResolvedValue(null);
      repositoryMock.createEmptyCart.mockRejectedValue(new Error('create failed'));

      await expect(getMyCart(userId)).rejects.toThrow('create failed');
    });
  });

  describe('addItemToCart', () => {
    it('adds an item using the rounded product price', async () => {
      productClientMock.getProductById.mockResolvedValue({ price: 99.999, quantity: 5 });
      repositoryMock.upsertCartItem.mockResolvedValue(makeCart());

      const result = await addItemToCart(userId, { productId, quantity: 2 });

      expect(productClientMock.getProductById).toHaveBeenCalledWith(productId);
      expect(repositoryMock.upsertCartItem).toHaveBeenCalledWith(userId, productId, 2, 100);
      expect(result.totalItems).toBe(2);
    });

    it('allows adding all available product quantity', async () => {
      productClientMock.getProductById.mockResolvedValue({ price: 50, quantity: 2 });
      repositoryMock.upsertCartItem.mockResolvedValue(makeCart());

      await expect(addItemToCart(userId, { productId, quantity: 2 })).resolves.toBeDefined();
    });

    it('rejects insufficient product quantity', async () => {
      productClientMock.getProductById.mockResolvedValue({ price: 50, quantity: 1 });

      await expect(addItemToCart(userId, { productId, quantity: 2 })).rejects.toMatchObject({
        statusCode: 400,
        message: 'Insufficient product quantity available',
      });
      expect(repositoryMock.upsertCartItem).not.toHaveBeenCalled();
    });

    it('propagates product lookup failures', async () => {
      productClientMock.getProductById.mockRejectedValue(new Error('product failed'));

      await expect(addItemToCart(userId, { productId, quantity: 1 })).rejects.toThrow(
        'product failed',
      );
      expect(repositoryMock.upsertCartItem).not.toHaveBeenCalled();
    });

    it('propagates cart upsert failures', async () => {
      productClientMock.getProductById.mockResolvedValue({ price: 50, quantity: 3 });
      repositoryMock.upsertCartItem.mockRejectedValue(new Error('upsert failed'));

      await expect(addItemToCart(userId, { productId, quantity: 1 })).rejects.toThrow(
        'upsert failed',
      );
    });
  });

  describe('updateCartItem', () => {
    it('updates item quantity using the latest rounded product price', async () => {
      productClientMock.getProductById.mockResolvedValue({ price: 12.345, quantity: 5 });
      repositoryMock.setCartItemQuantity.mockResolvedValue(makeCart());

      await updateCartItem(userId, productId, { quantity: 2 });

      expect(repositoryMock.setCartItemQuantity).toHaveBeenCalledWith(userId, productId, 2, 12.35);
    });

    it('rejects invalid product ids before product lookup', async () => {
      await expect(updateCartItem(userId, 'bad-id', { quantity: 1 })).rejects.toMatchObject({
        statusCode: 400,
        message: 'Invalid product id',
      });
      expect(productClientMock.getProductById).not.toHaveBeenCalled();
    });

    it('rejects insufficient product quantity', async () => {
      productClientMock.getProductById.mockResolvedValue({ price: 10, quantity: 0 });

      await expect(updateCartItem(userId, productId, { quantity: 1 })).rejects.toMatchObject({
        statusCode: 400,
        message: 'Insufficient product quantity available',
      });
      expect(repositoryMock.setCartItemQuantity).not.toHaveBeenCalled();
    });

    it('rejects missing cart items', async () => {
      productClientMock.getProductById.mockResolvedValue({ price: 10, quantity: 5 });
      repositoryMock.setCartItemQuantity.mockResolvedValue(null);

      await expect(updateCartItem(userId, productId, { quantity: 1 })).rejects.toMatchObject({
        statusCode: 404,
        message: 'Cart item not found',
      });
    });

    it('propagates item update failures', async () => {
      productClientMock.getProductById.mockResolvedValue({ price: 10, quantity: 5 });
      repositoryMock.setCartItemQuantity.mockRejectedValue(new Error('update failed'));

      await expect(updateCartItem(userId, productId, { quantity: 1 })).rejects.toThrow(
        'update failed',
      );
    });
  });

  describe('removeItemFromCart', () => {
    it('removes an item from the cart', async () => {
      repositoryMock.removeCartItem.mockResolvedValue(makeCart({ items: [] }));

      const result = await removeItemFromCart(userId, productId);

      expect(repositoryMock.removeCartItem).toHaveBeenCalledWith(userId, productId);
      expect(result.items).toEqual([]);
    });

    it('rejects invalid product ids before repository access', async () => {
      await expect(removeItemFromCart(userId, 'bad-id')).rejects.toMatchObject({
        statusCode: 400,
        message: 'Invalid product id',
      });
      expect(repositoryMock.removeCartItem).not.toHaveBeenCalled();
    });

    it('rejects missing carts', async () => {
      repositoryMock.removeCartItem.mockResolvedValue(null);

      await expect(removeItemFromCart(userId, productId)).rejects.toMatchObject({
        statusCode: 404,
        message: 'Cart not found',
      });
    });
  });

  describe('clearCart', () => {
    it('clears all cart items', async () => {
      repositoryMock.clearCartItems.mockResolvedValue(makeCart({ items: [] }));

      const result = await clearCart(userId);

      expect(repositoryMock.clearCartItems).toHaveBeenCalledWith(userId);
      expect(result.totalItems).toBe(0);
    });

    it('rejects missing carts', async () => {
      repositoryMock.clearCartItems.mockResolvedValue(null);

      await expect(clearCart(userId)).rejects.toMatchObject({
        statusCode: 404,
        message: 'Cart not found',
      });
    });

    it('propagates clear failures', async () => {
      repositoryMock.clearCartItems.mockRejectedValue(new Error('clear failed'));

      await expect(clearCart(userId)).rejects.toThrow('clear failed');
    });
  });
});
