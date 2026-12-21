const express = require('express');
const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const Upload = require('../models/Upload');
const { protect } = require('../middleware/auth');

const UPLOAD_DIR = path.join(__dirname, '../../uploads');
// File type is decided by the file's first bytes, never by its name.
const detect = (b) => {
  if (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.length > 12 && b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return 'png';
  if (b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
};

const router = express.Router();
router.post('/', protect, express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '2mb' }), async (req, res, next) => {
  try {
    const ext = Buffer.isBuffer(req.body) ? detect(req.body) : null;
    if (!ext) return res.status(400).json({ success: false, message: 'Upload a JPG, PNG or WebP image' });
    const contentType = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
    const saved = await Upload.create({ owner: req.user._id, contentType, data: req.body });
    return res.status(201).json({ success: true, data: { url: `${req.protocol}://${req.get('host')}/uploads/${saved.id}` } });
  } catch (error) {
    return next(error);
  }
});

// Public, read-only: serves an image stored in MongoDB.
const serveImage = async (req, res, next) => {
  try {
    if (!/^[a-f0-9]{24}$/.test(req.params.id)) return next();
    const image = await Upload.findById(req.params.id);
    if (!image) return next();
    res.set({ 'Cross-Origin-Resource-Policy': 'cross-origin', 'Cache-Control': 'public, max-age=86400' });
    return res.type(image.contentType).send(image.data);
  } catch (error) {
    return next(error);
  }
};

module.exports = { router, serveImage, UPLOAD_DIR };
