import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Types } from 'mongoose';
import type { ProductDocument } from '../types/product.types.ts';

const mockFn = () => jest.fn<(...args: any[]) => any>();

const repositoryMock = {
  findProductById: mockFn(),
  findProducts: mockFn(),
};

jest.unstable_mockModule('../repository/product.repository.ts', () => repositoryMock);

const { getProductById, getProducts } = await import('./product.service.ts');

const productId = new Types.ObjectId().toString();
const createdBy = new Types.ObjectId().toString();

const makeProduct = (overrides: Partial<ProductDocument> = {}): ProductDocument =>
  ({
    _id: new Types.ObjectId(productId),
    name: 'Phone',
    description: 'A solid phone',
    quantity: 10,
    brand: 'Acme',
    price: 199.99,
    images: ['https://cdn.example/phone.png'],
    category: ['electronics'],
    discount: 5,
    specifications: { color: 'black', warrantyYears: 1 },
    isDeleted: false,
    createdBy: new Types.ObjectId(createdBy),
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-02T00:00:00.000Z'),
    ...overrides,
  }) as ProductDocument;

describe('product service', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  describe('getProducts', () => {
    it('returns product list with pagination metadata', async () => {
      repositoryMock.findProducts.mockResolvedValue({
        products: [makeProduct()],
        total: 21,
      });

      const result = await getProducts({
        page: 2,
        limit: 10,
        sortBy: 'createdAt',
        sortOrder: 'desc',
      });

      expect(repositoryMock.findProducts).toHaveBeenCalledWith({
        page: 2,
        limit: 10,
        sortBy: 'createdAt',
        sortOrder: 'desc',
      });
      expect(result.pagination).toEqual({
        page: 2,
        limit: 10,
        total: 21,
        totalPages: 3,
      });
      expect(result.products[0]).toMatchObject({
        id: productId,
        brand: 'Acme',
        images: ['https://cdn.example/phone.png'],
        createdBy,
      });
    });

    it('normalizes optional product fields in list responses', async () => {
      repositoryMock.findProducts.mockResolvedValue({
        products: [
          makeProduct({
            brand: undefined,
            images: undefined,
            category: undefined,
            discount: undefined,
            specifications: undefined,
            createdBy: undefined,
          }),
        ],
        total: 1,
      });

      const result = await getProducts({
        page: 1,
        limit: 10,
        sortBy: 'createdAt',
        sortOrder: 'desc',
      });

      expect(result.products[0]).toMatchObject({
        brand: null,
        images: [],
        category: [],
        discount: null,
        specifications: {},
        createdBy: null,
      });
    });

    it('returns zero total pages when there are no products', async () => {
      repositoryMock.findProducts.mockResolvedValue({ products: [], total: 0 });

      const result = await getProducts({
        page: 1,
        limit: 10,
        sortBy: 'createdAt',
        sortOrder: 'desc',
      });

      expect(result.products).toEqual([]);
      expect(result.pagination.totalPages).toBe(0);
    });

    it('propagates product list repository failures', async () => {
      repositoryMock.findProducts.mockRejectedValue(new Error('list failed'));

      await expect(
        getProducts({ page: 1, limit: 10, sortBy: 'createdAt', sortOrder: 'desc' }),
      ).rejects.toThrow('list failed');
    });
  });

  describe('getProductById', () => {
    it('returns a product detail response', async () => {
      repositoryMock.findProductById.mockResolvedValue(makeProduct());

      const result = await getProductById(productId);

      expect(repositoryMock.findProductById).toHaveBeenCalledWith(productId);
      expect(result).toMatchObject({
        id: productId,
        name: 'Phone',
        brand: 'Acme',
        createdBy,
      });
    });

    it('rejects invalid product ids before repository lookup', async () => {
      await expect(getProductById('bad-id')).rejects.toMatchObject({
        statusCode: 400,
        message: 'Invalid product id',
      });
      expect(repositoryMock.findProductById).not.toHaveBeenCalled();
    });

    it('rejects missing products', async () => {
      repositoryMock.findProductById.mockResolvedValue(null);

      await expect(getProductById(productId)).rejects.toMatchObject({
        statusCode: 404,
        message: 'Product not found',
      });
    });

    it('propagates product lookup failures', async () => {
      repositoryMock.findProductById.mockRejectedValue(new Error('lookup failed'));

      await expect(getProductById(productId)).rejects.toThrow('lookup failed');
    });
  });
});
