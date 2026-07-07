import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Types } from 'mongoose';
import type { AddressDocument } from '../types/address.types.ts';

const mockFn = () => jest.fn<(...args: any[]) => any>();

const repositoryMock = {
  countAddressesByUserId: mockFn(),
  createAddress: mockFn(),
  findAddressByIdAndUserId: mockFn(),
  findAddressesByUserId: mockFn(),
  findFirstAddressByUserId: mockFn(),
  softDeleteAddressByIdAndUserId: mockFn(),
  unsetDefaultAddressesForUser: mockFn(),
  updateAddressByIdAndUserId: mockFn(),
};

jest.unstable_mockModule('../repository/address.repository.ts', () => repositoryMock);

const {
  createUserAddress,
  deleteAddress,
  getAddressById,
  getAddresses,
  setDefaultAddress,
  updateAddress,
} = await import('./address.service.ts');

const userId = new Types.ObjectId().toString();
const addressId = new Types.ObjectId().toString();
const fallbackAddressId = new Types.ObjectId().toString();

const makeAddress = (overrides: Partial<AddressDocument> = {}): AddressDocument =>
  ({
    _id: new Types.ObjectId(addressId),
    userId: new Types.ObjectId(userId),
    fullName: 'Test User',
    phoneNumber: '9999999999',
    addressLine1: 'Line 1',
    addressLine2: null,
    city: 'Bengaluru',
    state: 'Karnataka',
    postalCode: '560001',
    country: 'India',
    landmark: null,
    addressType: null,
    isDefault: false,
    isDeleted: false,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-02T00:00:00.000Z'),
    ...overrides,
  }) as AddressDocument;

const createPayload = {
  fullName: 'Test User',
  phoneNumber: '9999999999',
  addressLine1: 'Line 1',
  city: 'Bengaluru',
  state: 'Karnataka',
  postalCode: '560001',
  country: 'India',
};

describe('address service', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  describe('getAddresses', () => {
    it('returns all non-deleted user addresses', async () => {
      repositoryMock.findAddressesByUserId.mockResolvedValue([makeAddress()]);

      const result = await getAddresses(userId);

      expect(repositoryMock.findAddressesByUserId).toHaveBeenCalledWith(userId);
      expect(result[0]).toMatchObject({
        id: addressId,
        userId,
        addressLine2: null,
        landmark: null,
        addressType: null,
      });
    });

    it('propagates address list failures', async () => {
      repositoryMock.findAddressesByUserId.mockRejectedValue(new Error('list failed'));

      await expect(getAddresses(userId)).rejects.toThrow('list failed');
    });
  });

  describe('getAddressById', () => {
    it('returns a single address', async () => {
      repositoryMock.findAddressByIdAndUserId.mockResolvedValue(makeAddress());

      const result = await getAddressById(addressId, userId);

      expect(repositoryMock.findAddressByIdAndUserId).toHaveBeenCalledWith(addressId, userId);
      expect(result.id).toBe(addressId);
    });

    it('rejects missing addresses', async () => {
      repositoryMock.findAddressByIdAndUserId.mockResolvedValue(null);

      await expect(getAddressById(addressId, userId)).rejects.toMatchObject({
        statusCode: 404,
        message: 'Address not found',
      });
    });
  });

  describe('createUserAddress', () => {
    it('creates the first address as default', async () => {
      repositoryMock.countAddressesByUserId.mockResolvedValue(0);
      repositoryMock.createAddress.mockResolvedValue(makeAddress({ isDefault: true }));

      const result = await createUserAddress(userId, createPayload);

      expect(repositoryMock.unsetDefaultAddressesForUser).toHaveBeenCalledWith(userId);
      expect(repositoryMock.createAddress).toHaveBeenCalledWith(
        expect.objectContaining({
          fullName: 'Test User',
          addressLine2: null,
          landmark: null,
          addressType: null,
          isDefault: true,
          isDeleted: false,
        }),
      );
      expect(result.isDefault).toBe(true);
    });

    it('creates later addresses as non-default by default', async () => {
      repositoryMock.countAddressesByUserId.mockResolvedValue(2);
      repositoryMock.createAddress.mockResolvedValue(makeAddress({ isDefault: false }));

      await createUserAddress(userId, createPayload);

      expect(repositoryMock.unsetDefaultAddressesForUser).not.toHaveBeenCalled();
      expect(repositoryMock.createAddress).toHaveBeenCalledWith(
        expect.objectContaining({ isDefault: false }),
      );
    });

    it('unsets previous defaults when explicitly creating a default address', async () => {
      repositoryMock.countAddressesByUserId.mockResolvedValue(2);
      repositoryMock.createAddress.mockResolvedValue(makeAddress({ isDefault: true }));

      await createUserAddress(userId, { ...createPayload, isDefault: true });

      expect(repositoryMock.unsetDefaultAddressesForUser).toHaveBeenCalledWith(userId);
      expect(repositoryMock.createAddress).toHaveBeenCalledWith(
        expect.objectContaining({ isDefault: true }),
      );
    });

    it('propagates address count failures', async () => {
      repositoryMock.countAddressesByUserId.mockRejectedValue(new Error('count failed'));

      await expect(createUserAddress(userId, createPayload)).rejects.toThrow('count failed');
      expect(repositoryMock.createAddress).not.toHaveBeenCalled();
    });
  });

  describe('updateAddress', () => {
    it('updates only defined fields', async () => {
      repositoryMock.findAddressByIdAndUserId.mockResolvedValue(makeAddress());
      repositoryMock.updateAddressByIdAndUserId.mockResolvedValue(makeAddress({ city: 'Mumbai' }));

      await updateAddress(addressId, userId, {
        city: 'Mumbai',
        addressLine2: undefined,
      });

      expect(repositoryMock.updateAddressByIdAndUserId).toHaveBeenCalledWith(addressId, userId, {
        city: 'Mumbai',
      });
    });

    it('unsets previous defaults when setting an address as default', async () => {
      repositoryMock.findAddressByIdAndUserId.mockResolvedValue(makeAddress());
      repositoryMock.updateAddressByIdAndUserId.mockResolvedValue(makeAddress({ isDefault: true }));

      await updateAddress(addressId, userId, { isDefault: true });

      expect(repositoryMock.unsetDefaultAddressesForUser).toHaveBeenCalledWith(userId);
    });

    it('does not unset defaults when isDefault is false', async () => {
      repositoryMock.findAddressByIdAndUserId.mockResolvedValue(makeAddress({ isDefault: true }));
      repositoryMock.updateAddressByIdAndUserId.mockResolvedValue(makeAddress({ isDefault: false }));

      await updateAddress(addressId, userId, { isDefault: false });

      expect(repositoryMock.unsetDefaultAddressesForUser).not.toHaveBeenCalled();
      expect(repositoryMock.updateAddressByIdAndUserId).toHaveBeenCalledWith(addressId, userId, {
        isDefault: false,
      });
    });

    it('rejects missing addresses before updating', async () => {
      repositoryMock.findAddressByIdAndUserId.mockResolvedValue(null);

      await expect(updateAddress(addressId, userId, { city: 'Mumbai' })).rejects.toMatchObject({
        statusCode: 404,
        message: 'Address not found',
      });
      expect(repositoryMock.updateAddressByIdAndUserId).not.toHaveBeenCalled();
    });

    it('rejects when the update returns no address', async () => {
      repositoryMock.findAddressByIdAndUserId.mockResolvedValue(makeAddress());
      repositoryMock.updateAddressByIdAndUserId.mockResolvedValue(null);

      await expect(updateAddress(addressId, userId, { city: 'Mumbai' })).rejects.toMatchObject({
        statusCode: 404,
        message: 'Address not found',
      });
    });

    it('rejects empty address updates instead of writing an empty payload', async () => {
      repositoryMock.findAddressByIdAndUserId.mockResolvedValue(makeAddress());

      await expect(updateAddress(addressId, userId, {})).rejects.toMatchObject({
        statusCode: 400,
        message: 'No address fields provided',
      });
      expect(repositoryMock.updateAddressByIdAndUserId).not.toHaveBeenCalled();
    });
  });

  describe('setDefaultAddress', () => {
    it('sets an address as default', async () => {
      repositoryMock.findAddressByIdAndUserId.mockResolvedValue(makeAddress());
      repositoryMock.updateAddressByIdAndUserId.mockResolvedValue(makeAddress({ isDefault: true }));

      const result = await setDefaultAddress(addressId, userId);

      expect(repositoryMock.unsetDefaultAddressesForUser).toHaveBeenCalledWith(userId);
      expect(repositoryMock.updateAddressByIdAndUserId).toHaveBeenCalledWith(addressId, userId, {
        isDefault: true,
      });
      expect(result.isDefault).toBe(true);
    });

    it('rejects missing addresses before changing defaults', async () => {
      repositoryMock.findAddressByIdAndUserId.mockResolvedValue(null);

      await expect(setDefaultAddress(addressId, userId)).rejects.toMatchObject({
        statusCode: 404,
        message: 'Address not found',
      });
      expect(repositoryMock.unsetDefaultAddressesForUser).not.toHaveBeenCalled();
    });
  });

  describe('deleteAddress', () => {
    it('soft deletes a non-default address without fallback default changes', async () => {
      repositoryMock.softDeleteAddressByIdAndUserId.mockResolvedValue(makeAddress());

      const result = await deleteAddress(addressId, userId);

      expect(result).toEqual({ deleted: true, id: addressId });
      expect(repositoryMock.findFirstAddressByUserId).not.toHaveBeenCalled();
    });

    it('promotes a fallback address when deleting the default address', async () => {
      repositoryMock.softDeleteAddressByIdAndUserId.mockResolvedValue(makeAddress({ isDefault: true }));
      repositoryMock.findFirstAddressByUserId.mockResolvedValue(
        makeAddress({ _id: new Types.ObjectId(fallbackAddressId), isDefault: false }),
      );

      await deleteAddress(addressId, userId);

      expect(repositoryMock.unsetDefaultAddressesForUser).toHaveBeenCalledWith(userId);
      expect(repositoryMock.updateAddressByIdAndUserId).toHaveBeenCalledWith(
        fallbackAddressId,
        userId,
        { isDefault: true },
      );
    });

    it('does not set a fallback default when no fallback exists', async () => {
      repositoryMock.softDeleteAddressByIdAndUserId.mockResolvedValue(makeAddress({ isDefault: true }));
      repositoryMock.findFirstAddressByUserId.mockResolvedValue(null);

      await deleteAddress(addressId, userId);

      expect(repositoryMock.unsetDefaultAddressesForUser).not.toHaveBeenCalled();
      expect(repositoryMock.updateAddressByIdAndUserId).not.toHaveBeenCalled();
    });

    it('rejects missing addresses', async () => {
      repositoryMock.softDeleteAddressByIdAndUserId.mockResolvedValue(null);

      await expect(deleteAddress(addressId, userId)).rejects.toMatchObject({
        statusCode: 404,
        message: 'Address not found',
      });
    });

    it('propagates fallback promotion failures', async () => {
      repositoryMock.softDeleteAddressByIdAndUserId.mockResolvedValue(makeAddress({ isDefault: true }));
      repositoryMock.findFirstAddressByUserId.mockResolvedValue(
        makeAddress({ _id: new Types.ObjectId(fallbackAddressId) }),
      );
      repositoryMock.updateAddressByIdAndUserId.mockRejectedValue(new Error('fallback failed'));

      await expect(deleteAddress(addressId, userId)).rejects.toThrow('fallback failed');
    });
  });
});
