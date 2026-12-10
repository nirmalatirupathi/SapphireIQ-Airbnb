import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createListingFormData,
  formatListingApiError,
  mergePlaceDetails,
  validateListingImage,
} from './listingForm.js';

test('merges place address, coordinates, and location components without losing form fields', () => {
  const existingForm = {
    title: 'Lake house',
    address: 'Old address',
    city: 'Old city',
    state: 'Old state',
    country: 'Old country',
    lat: '',
    lng: '',
    pricePerNight: '150',
  };

  const updatedForm = mergePlaceDetails(existingForm, {
    address: '10 Main Street, Paris',
    lat: 48.8566,
    lng: 2.3522,
    addressComponents: [
      { long_name: 'Paris', types: ['locality'] },
      { long_name: 'Ile-de-France', types: ['administrative_area_level_1'] },
      { long_name: 'France', types: ['country'] },
    ],
  });

  assert.deepEqual(updatedForm, {
    ...existingForm,
    address: '10 Main Street, Paris',
    city: 'Paris',
    state: 'Ile-de-France',
    country: 'France',
    lat: '48.8566',
    lng: '2.3522',
  });
});

test('preserves existing location components when a place omits them', () => {
  const currentForm = { city: 'Existing city', state: 'Existing state', country: 'Existing country' };

  assert.deepEqual(mergePlaceDetails(currentForm, { address: 'New address' }), {
    ...currentForm,
    address: 'New address',
  });
});

test('validates supported listing image formats and the 10 MB limit', () => {
  assert.equal(validateListingImage({
    name: 'cover.JPEG',
    type: 'image/jpeg',
    size: 10 * 1024 * 1024,
  }), null);
  assert.match(validateListingImage({
    name: 'animation.gif',
    type: 'image/gif',
    size: 100,
  }), /Only JPEG, PNG, and WebP/);
  assert.match(validateListingImage({
    name: 'large.png',
    type: 'image/png',
    size: 10 * 1024 * 1024 + 1,
  }), /10 MB or smaller/);
  assert.match(validateListingImage({
    name: 'fake.png',
    type: 'image/jpeg',
    size: 100,
  }), /Only JPEG, PNG, and WebP/);
});

test('builds the listing multipart payload with backend field names and JSON amenities', () => {
  const image = new Blob(['image'], { type: 'image/png' });
  const form = {
    title: 'Lake house',
    description: 'Quiet stay',
    propertyType: 'house',
    address: '1 Main Street',
    city: 'Paris',
    state: 'Ile-de-France',
    country: 'France',
    zipCode: '75001',
    pricePerNight: '120.50',
    currency: 'eur',
    cleaningFee: '',
    serviceFee: '5',
    capacity: '4',
    bedrooms: '2',
    bathrooms: '1',
    amenities: ['Wi-Fi', 'Pool'],
    cancellationPolicy: 'moderate',
    checkInTime: '15:00',
    checkOutTime: '11:00',
    lat: '48.8566',
    lng: '2.3522',
  };

  const data = createListingFormData(form, [image, image]);
  assert.equal(data.getAll('images').length, 2);
  assert.equal(data.get('pricePerNight'), '120.50');
  assert.equal(data.get('currency'), 'eur');
  assert.equal(data.get('cleaningFee'), '0');
  assert.equal(data.get('amenities'), '["Wi-Fi","Pool"]');
  assert.equal(data.get('capacity'), '4');
  assert.equal(data.get('lat'), '48.8566');
  assert.equal(data.get('lng'), '2.3522');
});

test('includes field-level backend errors in the displayed listing error', () => {
  assert.equal(
    formatListingApiError({
      message: 'Invalid listing input',
      errors: [{ field: 'images', message: 'at least one image is required' }],
    }, 'Failed to create listing'),
    'Invalid listing input: images: at least one image is required'
  );
});
