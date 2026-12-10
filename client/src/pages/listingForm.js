const allowedImageTypes = new Map([
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.png', 'image/png'],
  ['.webp', 'image/webp'],
]);

const MAX_IMAGE_SIZE_BYTES = 10 * 1024 * 1024;

export const mergePlaceDetails = (currentForm, place) => {
  const updates = {
    address: place.address ?? currentForm.address,
  };
  if (place.lat !== undefined && place.lat !== null) updates.lat = String(place.lat);
  if (place.lng !== undefined && place.lng !== null) updates.lng = String(place.lng);
  const components = place.addressComponents || [];

  components.forEach((component) => {
    const types = component.types || [];
    if (types.includes('locality')) updates.city = component.long_name;
    if (types.includes('administrative_area_level_1')) updates.state = component.long_name;
    if (types.includes('country')) updates.country = component.long_name;
  });

  return { ...currentForm, ...updates };
};

export const validateListingImage = (file) => {
  const extension = file?.name?.slice(file.name.lastIndexOf('.')).toLowerCase();
  if (!file || allowedImageTypes.get(extension) !== file.type) {
    return 'Only JPEG, PNG, and WebP image files are allowed';
  }
  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    return 'Each image must be 10 MB or smaller';
  }
  return null;
};

export const createListingFormData = (form, images) => {
  const formData = new FormData();
  images.forEach((image) => formData.append('images', image));

  const fields = {
    title: form.title,
    description: form.description,
    propertyType: form.propertyType,
    address: form.address,
    city: form.city,
    state: form.state,
    country: form.country,
    zipCode: form.zipCode,
    pricePerNight: form.pricePerNight,
    currency: form.currency,
    cleaningFee: form.cleaningFee || '0',
    serviceFee: form.serviceFee || '0',
    capacity: form.capacity,
    bedrooms: form.bedrooms,
    bathrooms: form.bathrooms,
    amenities: JSON.stringify(form.amenities),
    cancellationPolicy: form.cancellationPolicy,
    checkInTime: form.checkInTime,
    checkOutTime: form.checkOutTime,
    lat: form.lat,
    lng: form.lng,
  };
  Object.entries(fields).forEach(([field, value]) => formData.append(field, value));
  return formData;
};

export const formatListingApiError = (data, fallback) => {
  const message = data?.message || fallback;
  if (!Array.isArray(data?.errors) || data.errors.length === 0) {
    return message;
  }
  const details = data.errors
    .map(({ field, message: errorMessage }) =>
      field && errorMessage ? `${field}: ${errorMessage}` : errorMessage
    )
    .filter(Boolean);
  return details.length ? `${message}: ${details.join('; ')}` : message;
};
