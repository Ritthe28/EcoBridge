import multer from 'multer';
import { getCloudinary } from '../config/cloudinary.js';
import { fail } from '../utils/http.js';

const mimeTypes = ['image/jpeg', 'image/png', 'image/webp'];
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 10, fields: 35, fieldSize: 60 * 1024, parts: 45 },
  fileFilter(req, file, callback) {
    const isDocument = file.fieldname === 'documents' && file.mimetype === 'application/pdf';
    const error = Object.assign(new Error('Please upload JPEG, PNG, WebP, or PDF for centre documents.'), { status: 400 });
    callback(mimeTypes.includes(file.mimetype) || isDocument ? null : error, true);
  }
});

export const files = (name, max = 1) => upload.array(name, max);

function matchesFile(file) {
  const bytes = file.buffer;
  if (file.mimetype === 'image/jpeg') return bytes.subarray(0, 3).toString('hex') === 'ffd8ff';
  if (file.mimetype === 'image/png') return bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a';
  if (file.mimetype === 'image/webp') return bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
  return bytes.toString('ascii', 0, 5) === '%PDF-';
}

export async function removeFiles(images = []) {
  if (!images.some(image => image?.publicId)) return;
  try {
    const cloudinary = getCloudinary();
    for (const image of images) {
      if (image?.publicId) await cloudinary.uploader.destroy(image.publicId, { type: image.deliveryType || 'upload', invalidate: true });
    }
  } catch {
    console.error('Cloudinary cleanup failed.');
  }
}

export async function withUploads(incoming, folder, save, isPrivate = false) {
  const images = [];
  try {
    for (const file of incoming || []) {
      if (!matchesFile(file)) fail(400, 'The file contents do not match the selected file type.');
      const cloudinary = getCloudinary();
      const deliveryType = isPrivate ? 'authenticated' : 'upload';
      const result = await new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream({ folder: 'ecobridge/' + folder, type: deliveryType, resource_type: 'image' }, (error, uploaded) => {
          if (error) reject(Object.assign(new Error('File upload failed. Please try again.'), { status: 502 }));
          else resolve(uploaded);
        });
        stream.end(file.buffer);
      });
      images.push({ url: result.secure_url, publicId: result.public_id, format: result.format, deliveryType });
    }
    return await save(images);
  } catch (error) {
    await removeFiles(images);
    throw error;
  }
}

export function signedDocument(image) {
  return getCloudinary().utils.private_download_url(image.publicId, image.format, {
    type: 'authenticated',
    resource_type: 'image',
    expires_at: Math.floor(Date.now() / 1000) + 300
  });
}
