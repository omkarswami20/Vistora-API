function createPropertyController(propertyService, descriptionService) {
  return {
    // POST /api/properties/generate-description - AI draft for the host to review
    async generateDescription(request) {
      return descriptionService.generate(request.body);
    },

    // POST /api/properties/photos - raw image bytes in, a URL out
    async uploadPhoto(request, reply) {
      const mime = request.headers['content-type'];
      return reply
        .code(201)
        .send(await propertyService.uploadPhoto(request.user.id, mime, request.body));
    },

    // GET /api/properties/photos/:id
    async getPhoto(request, reply) {
      const photo = await propertyService.getPhoto(request.params.id);
      return (
        reply
          .header('content-type', photo.mime)
          .header('cache-control', 'public, max-age=31536000, immutable')
          // The frontend runs on another origin and must be allowed to display the image.
          .header('cross-origin-resource-policy', 'cross-origin')
          .send(photo.bytes)
      );
    },

    // GET /api/properties/amenities - the choices for the listing form
    async getAmenities() {
      return { amenities: await propertyService.getAmenities() };
    },

    // POST /api/properties - a host lists a new property
    async createProperty(request, reply) {
      const property = await propertyService.createProperty(request.user.id, request.body);

      return reply.code(201).send({ message: 'Property created successfully', property });
    },

    // PATCH /api/properties/:id - the owner edits a listing
    async updateProperty(request) {
      const property = await propertyService.updateProperty(
        request.user.id,
        request.params.id,
        request.body,
      );
      return { message: 'Property updated successfully', property };
    },

    // DELETE /api/properties/:id - the owner removes a listing
    async deleteProperty(request) {
      await propertyService.deleteProperty(request.user.id, request.params.id);
      return { message: 'Property deleted successfully' };
    },

    // GET /api/properties/:id - one property with images, amenities and host
    async getPropertyById(request) {
      const property = await propertyService.getPropertyById(request.params.id);
      return { property };
    },

    // GET /api/properties/my-properties - the logged-in host's own listings
    async getMyProperties(request) {
      const properties = await propertyService.getPropertiesByHost(request.user.id);
      return { count: properties.length, properties };
    },

    // GET /api/properties - public browsing of active properties (paginated)
    async getAllProperties(request) {
      const { total, properties } = await propertyService.searchProperties(request.query);
      return { count: properties.length, total, properties };
    },
  };
}

module.exports = createPropertyController;
