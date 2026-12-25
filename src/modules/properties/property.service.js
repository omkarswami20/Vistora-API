const AppError = require('../../utils/appError');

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

// Someone else's listing gets the same answer as a missing one, so ids reveal nothing.
const notFound = () => new AppError('Property not found', 404);

function createPropertyService({ propertyRepository }) {
  return {
    getAmenities() {
      return propertyRepository.findAllAmenities();
    },

    createProperty(hostId, data) {
      const { images, amenity_ids: amenityIds, ...fields } = data;

      return rejectUnknownAmenity(
        propertyRepository.createPropertyWithDetails(
          {
            host_id: hostId,
            title: fields.title,
            description: fields.description ?? null,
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
      if (fields.description === '') fields.description = null;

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
      if (!(await propertyRepository.deleteProperty(propertyId, hostId))) throw notFound();
    },

    async getPropertyById(propertyId) {
      const property = await propertyRepository.findPropertyById(propertyId);

      if (!property) {
        throw new AppError('Property not found', 404);
      }
      return property;
    },

    getPropertiesByHost(hostId) {
      return propertyRepository.findPropertiesByHostId(hostId);
    },

    getAllActiveProperties({ limit, offset }) {
      return propertyRepository.findAllActiveProperties({ limit, offset });
    },
  };
}

module.exports = createPropertyService;
