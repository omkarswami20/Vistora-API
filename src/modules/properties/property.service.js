const crypto = require('crypto');
const AppError = require('../../utils/appError');
const { assertAllowedContent } = require('../../utils/contentPolicy');

// 23503 = foreign key violation: the only foreign key a client controls here is the amenity id.
async function rejectUnknownAmenity(save) {
  try {
    return await save;
  } catch (error) {
    if (error.code === '23503') {
      throw new AppError('Unknown amenity id', 400);
    }
    throw error;
  }
}

// The file's first bytes must match the declared type, so a script cannot be stored as a "photo".
const SIGNATURES = {
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': (b) => b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')),
  'image/webp': (b) =>
    b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP',
};

// Someone else's listing gets the same answer as a missing one, so ids reveal nothing.
const notFound = () => new AppError('Property not found', 404);
const duplicate = () =>
  new AppError('You already have a listing with this title and location', 409);

function createPropertyService({ propertyRepository }) {
  return {
    getAmenities() {
      return propertyRepository.findAllAmenities();
    },

    async createProperty(hostId, data) {
      const { images, amenity_ids: amenityIds, ...fields } = data;
      assertAllowedContent(fields.title, fields.location, fields.description);
      if (await propertyRepository.hasSameListing(hostId, fields.title, fields.location)) {
        throw duplicate();
      }

      return rejectUnknownAmenity(
        propertyRepository.createPropertyWithDetails(
          {
            host_id: hostId,
            title: fields.title,
            description: fields.description || null,
            location: fields.location,
            price_per_night: fields.price_per_night,
            max_guests: fields.max_guests,
          },
          images,
          amenityIds,
        ),
      );
    },

    async updateProperty(hostId, propertyId, data) {
      const { images, amenity_ids: amenityIds, ...fields } = data;
      assertAllowedContent(fields.title, fields.location, fields.description);
      if (fields.description === '') fields.description = null;
      if (
        fields.title &&
        fields.location &&
        (await propertyRepository.hasSameListing(hostId, fields.title, fields.location, propertyId))
      ) {
        throw duplicate();
      }

      const property = await rejectUnknownAmenity(
        propertyRepository.updatePropertyWithDetails(
          propertyId,
          hostId,
          fields,
          images,
          amenityIds,
        ),
      );
      if (!property) throw notFound();
      return property;
    },

    async deleteProperty(hostId, propertyId) {
      if (await propertyRepository.hasUpcomingStay(propertyId, hostId)) {
        throw new AppError('Cancel the confirmed stays before deleting this listing', 409);
      }
      if (!(await propertyRepository.deleteProperty(propertyId, hostId))) throw notFound();
    },

    async uploadPhoto(ownerId, mime, bytes) {
      if (!Buffer.isBuffer(bytes) || !SIGNATURES[mime]?.(bytes)) {
        throw new AppError('Upload a JPEG, PNG or WebP image', 400);
      }
      const id = crypto.randomUUID();
      await propertyRepository.savePhoto(id, ownerId, mime, bytes);
      return { url: `/api/properties/photos/${id}` };
    },

    async getPhoto(id) {
      const photo = await propertyRepository.findPhoto(id);
      if (!photo) throw new AppError('Photo not found', 404);
      return photo;
    },

    async getPropertyById(propertyId) {
      const property = await propertyRepository.findPropertyById(propertyId);
      if (!property) throw notFound();
      return property;
    },

    getPropertiesByHost(hostId) {
      return propertyRepository.findPropertiesByHostId(hostId);
    },

    searchProperties({ amenities, ...filters }) {
      const amenityIds = amenities ? [...new Set(amenities.split(',').map(Number))] : [];
      return propertyRepository.searchProperties({ ...filters, amenityIds });
    },
  };
}

module.exports = createPropertyService;
