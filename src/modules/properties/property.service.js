const AppError = require('../../utils/appError');

function createPropertyService({ propertyRepository }) {
  return {
    getAmenities() {
      return propertyRepository.findAllAmenities();
    },

    createProperty(hostId, data) {
      const { images, amenity_ids: amenityIds, ...fields } = data;

      return propertyRepository.createPropertyWithDetails(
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
      );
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
