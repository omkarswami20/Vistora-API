const propertyService = require('./property.service');
const AppError = require('../../utils/appError');

// POST /api/properties - Host lists a new property
async function createProperty(request, reply) {
  if (!request.user?.id) {
    throw new AppError('Unauthorized: User information missing', 401);
  }

  if (!request.body) {
    throw new AppError('Request body is missing', 400);
  }

  const property = await propertyService.createProperty(request.user.id, request.body);

  return reply.code(201).send({
    message: 'Property created successfully',
    property: property ?? null,
  });
}

// GET /api/properties/:id - Single property details
async function getPropertyById(request) {
  const propertyId = request.params?.id;

  if (!propertyId) {
    throw new AppError('Property ID is required', 400);
  }

  const property = await propertyService.getPropertyById(propertyId);

  return { property: property ?? null };
}

// GET /api/properties/my-properties - Host's own listings
async function getMyProperties(request) {
  if (!request.user?.id) {
    throw new AppError('Unauthorized: User information missing', 401);
  }

  const properties = await propertyService.getPropertiesByHost(request.user.id);

  return {
    count: properties?.length ?? 0,
    properties: properties ?? [],
  };
}

// GET /api/properties - Public browse of all active properties
async function getAllProperties() {
  const properties = await propertyService.getAllActiveProperties();

  return {
    count: properties?.length ?? 0,
    properties: properties ?? [],
  };
}

module.exports = {
  createProperty,
  getPropertyById,
  getMyProperties,
  getAllProperties,
};
