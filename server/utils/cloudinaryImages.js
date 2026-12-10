import cloudinary from '../config/cloudinary.js';

export const uploadImage = (file, folder) =>
  new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder, resource_type: 'image' },
      (error, result) => {
        if (error) {
          reject(error);
        } else if (!result?.secure_url || !result?.public_id) {
          reject(new Error('Cloudinary returned an incomplete image result'));
        } else {
          resolve(result);
        }
      }
    );
    stream.end(file.buffer);
  });

export const deleteCloudinaryImage = async (publicId) => {
  if (typeof publicId !== 'string' || !publicId.trim()) {
    throw new Error('A stored Cloudinary public ID is required');
  }
  return cloudinary.uploader.destroy(publicId, { resource_type: 'image' });
};
