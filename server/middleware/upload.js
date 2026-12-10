import multer from 'multer';
import path from 'node:path';

const storage = multer.memoryStorage();
const allowedMimeTypes = {
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

const fileFilter = (req, file, cb) => {
  const extension = path.extname(file.originalname).toLowerCase();
  if (allowedMimeTypes[extension] === file.mimetype) {
    cb(null, true);
  } else {
    cb(new Error('Only JPEG, PNG, and WebP image files are allowed'), false);
  }
};

export const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 10 * 1024 * 1024 },
});

const handleUpload = (handler, field, maxCount = 1) => (req, res, next) => {
  handler(req, res, (error) => {
    if (!error) {
      return next();
    }

    if (error.name === 'MulterError' || error.message === 'Only JPEG, PNG, and WebP image files are allowed') {
      const message = error.code === 'LIMIT_FILE_SIZE'
        ? 'each file must be 10 MB or smaller'
        : error.code === 'LIMIT_UNEXPECTED_FILE'
          ? `use the "${field}" field and upload no more than ${maxCount} file${maxCount === 1 ? '' : 's'}`
          : error.message === 'Only JPEG, PNG, and WebP image files are allowed'
            ? error.message
            : 'image upload limits were exceeded';
      return res.status(400).json({
        success: false,
        message: 'Invalid image upload',
        errors: [{ field, message }],
      });
    }

    next(error);
  });
};

export const parseImageArray = (field, maxCount) =>
  handleUpload(upload.array(field, maxCount), field, maxCount);

export const parseSingleImage = (field) =>
  handleUpload(upload.single(field), field);

const hasValidImageSignature = (file) => {
  const { buffer, mimetype } = file;
  if (!Buffer.isBuffer(buffer)) return false;
  if (mimetype === 'image/jpeg') {
    return buffer.length >= 3 &&
      buffer[0] === 0xff &&
      buffer[1] === 0xd8 &&
      buffer[2] === 0xff;
  }
  if (mimetype === 'image/png') {
    return buffer.length >= 8 &&
      buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  if (mimetype === 'image/webp') {
    return buffer.length >= 12 &&
      buffer.toString('ascii', 0, 4) === 'RIFF' &&
      buffer.toString('ascii', 8, 12) === 'WEBP';
  }
  return false;
};

export const validateUploadedImages = (field = 'images') => (req, res, next) => {
  const files = req.file ? [req.file] : (req.files || []);
  if (files.some((file) => !hasValidImageSignature(file))) {
    return res.status(400).json({
      success: false,
      message: 'Invalid image upload',
      errors: [{ field, message: 'file contents must match JPEG, PNG, or WebP image data' }],
    });
  }
  next();
};