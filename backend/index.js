

// // server.js
// import express from 'express';
// import cors from 'cors';
// import multer from 'multer';
// import fs from 'fs/promises';
// import path from 'path';
// import Jimp from 'jimp';

// const app = express();
// app.use(cors());
// app.use(express.json());

// const UPLOADS = './uploads';
// await fs.mkdir(UPLOADS, { recursive: true });

// const upload = multer({ dest: UPLOADS });
// const PORT = 3000;

// // ----------- Utility: Embed message -----------
// function embedDataInImage(image, buffer) {
//   const bits = [];
//   const length = buffer.length;

//   // 32-bit message length
//   for (let i = 31; i >= 0; i--) bits.push((length >> i) & 1);
//   for (const byte of buffer)
//     for (let i = 7; i >= 0; i--) bits.push((byte >> i) & 1);

//   const totalPixels = image.bitmap.width * image.bitmap.height;
//   if (bits.length > totalPixels)
//     throw new Error('Message too large for this image.');

//   let bitIndex = 0;
//   for (let y = 0; y < image.bitmap.height && bitIndex < bits.length; y++) {
//     for (let x = 0; x < image.bitmap.width && bitIndex < bits.length; x++) {
//       const idx = image.getPixelIndex(x, y);
//       const r = image.bitmap.data[idx];
//       const g = image.bitmap.data[idx + 1];
//       const b = image.bitmap.data[idx + 2];
//       const a = image.bitmap.data[idx + 3];

//       const newB = (b & 0xfe) | bits[bitIndex++];
//       const newColor = Jimp.rgbaToInt(r, g, newB, a);
//       image.setPixelColor(newColor, x, y);
//     }
//   }
//   return image;
// }

// // ----------- Utility: Extract message -----------
// function extractDataFromImage(image) {
//   const bits = [];
//   for (let y = 0; y < image.bitmap.height; y++) {
//     for (let x = 0; x < image.bitmap.width; x++) {
//       const idx = image.getPixelIndex(x, y);
//       const b = image.bitmap.data[idx + 2];
//       bits.push(b & 1);
//     }
//   }

//   if (bits.length < 32) throw new Error('Invalid image or no hidden data.');

//   let length = 0;
//   for (let i = 0; i < 32; i++) length = (length << 1) | bits[i];

//   const dataBits = bits.slice(32, 32 + length * 8);
//   const buffer = Buffer.alloc(length);
//   for (let i = 0; i < length; i++) {
//     let byte = 0;
//     for (let j = 0; j < 8; j++) byte = (byte << 1) | dataBits[i * 8 + j];
//     buffer[i] = byte;
//   }

//   return buffer;
// }

// // ----------- Encode Route -----------
// app.post('/api/encode', upload.single('image'), async (req, res) => {
//   try {
//     const { message, passphrase } = req.body;
//     const file = req.file;

//     if (!file) return res.status(400).json({ error: 'No image uploaded.' });
//     if (!message) return res.status(400).json({ error: 'Message is required.' });

//     const image = await Jimp.read(file.path);
//     const msgBuffer = Buffer.from(message, 'utf-8');

//     // You could use passphrase for encryption later if desired
//     const encoded = embedDataInImage(image, msgBuffer);
//     const buffer = await encoded.getBufferAsync(Jimp.MIME_PNG);

//     await fs.unlink(file.path);

//     res.setHeader('Content-Type', 'image/png');
//     res.setHeader('Content-Disposition', 'attachment; filename="stego.png"');
//     res.send(buffer);
//   } catch (err) {
//     console.error('Encode error:', err);
//     res.status(500).json({ error: err.message });
//   }
// });

// // ----------- Decode Route -----------
// app.post('/api/decode', upload.single('image'), async (req, res) => {
//   try {
//     const { passphrase } = req.body;
//     const file = req.file;

//     if (!file) return res.status(400).json({ error: 'No image uploaded.' });

//     const image = await Jimp.read(file.path);
//     const data = extractDataFromImage(image);
//     const message = data.toString('utf-8');

//     await fs.unlink(file.path);

//     // Passphrase currently unused, but accepted
//     res.json({ message });
//   } catch (err) {
//     console.error('Decode error:', err);
//     res.status(500).json({ error: err.message });
//   }
// });

// // ----------- Start Server -----------
// app.listen(PORT, () =>
//   console.log(`✅ Backend running at http://localhost:${PORT}`)
// );









import express from 'express';
import cors from 'cors';
import multer from 'multer';
import fs from 'fs/promises';
import path from 'path';
import Jimp from 'jimp';
import crypto from 'crypto';
import dotenv from "dotenv";

// Load environment variables from .env file
dotenv.config();
const app = express();
app.use(cors());
app.use(express.json());

const UPLOADS = './uploads';
await fs.mkdir(UPLOADS, { recursive: true });

const upload = multer({ dest: UPLOADS });
const PORT = process.env.PORT || 3000;
// app.listen(PORT, () => console.log(`Server running on port ${PORT}`));


// ===== Utility: AES Encryption / Decryption =====
function encryptMessage(message, passphrase) {
  const iv = crypto.randomBytes(16); // initialization vector
  const key = crypto.scryptSync(passphrase, 'stego-salt', 32); // derive key
  const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
  const encrypted = Buffer.concat([cipher.update(message, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, encrypted]); // prepend IV for later decryption
}

function decryptMessage(buffer, passphrase) {
  const iv = buffer.subarray(0, 16);
  const encrypted = buffer.subarray(16);
  const key = crypto.scryptSync(passphrase, 'stego-salt', 32);
  const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return decrypted.toString('utf8');
}

// ===== Utility: Embed bits =====
function embedDataInImage(image, buffer) {
  const bits = [];
  const length = buffer.length;

  // 32-bit length header
  for (let i = 31; i >= 0; i--) bits.push((length >> i) & 1);
  for (const byte of buffer)
    for (let i = 7; i >= 0; i--) bits.push((byte >> i) & 1);

  const totalPixels = image.bitmap.width * image.bitmap.height;
  if (bits.length > totalPixels)
    throw new Error('Message too large for this image.');

  let bitIndex = 0;
  for (let y = 0; y < image.bitmap.height && bitIndex < bits.length; y++) {
    for (let x = 0; x < image.bitmap.width && bitIndex < bits.length; x++) {
      const idx = image.getPixelIndex(x, y);
      const r = image.bitmap.data[idx];
      const g = image.bitmap.data[idx + 1];
      const b = image.bitmap.data[idx + 2];
      const a = image.bitmap.data[idx + 3];

      const newB = (b & 0xfe) | bits[bitIndex++];
      const newColor = Jimp.rgbaToInt(r, g, newB, a);
      image.setPixelColor(newColor, x, y);
    }
  }
  return image;
}

// ===== Utility: Extract bits =====
function extractDataFromImage(image) {
  const bits = [];
  for (let y = 0; y < image.bitmap.height; y++) {
    for (let x = 0; x < image.bitmap.width; x++) {
      const idx = image.getPixelIndex(x, y);
      const b = image.bitmap.data[idx + 2];
      bits.push(b & 1);
    }
  }

  if (bits.length < 32) throw new Error('Invalid image or no hidden data.');

  let length = 0;
  for (let i = 0; i < 32; i++) length = (length << 1) | bits[i];

  const dataBits = bits.slice(32, 32 + length * 8);
  const buffer = Buffer.alloc(length);
  for (let i = 0; i < length; i++) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | dataBits[i * 8 + j];
    buffer[i] = byte;
  }

  return buffer;
}

// ===== ENCODE =====
app.post('/api/encode', upload.single('image'), async (req, res) => {
  try {
    const { message, passphrase } = req.body;
    const file = req.file;

    if (!file) return res.status(400).json({ error: 'No image uploaded.' });
    if (!message || !passphrase)
      return res.status(400).json({ error: 'Message and passphrase required.' });

    const image = await Jimp.read(file.path);
    const encrypted = encryptMessage(message, passphrase);

    const encoded = embedDataInImage(image, encrypted);
    const buffer = await encoded.getBufferAsync(Jimp.MIME_PNG);

    await fs.unlink(file.path);

    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Content-Disposition', 'attachment; filename="stego.png"');
    res.send(buffer);
  } catch (err) {
    console.error('Encode error:', err);
    res.status(500).json({ error: err.message });
  }
});

// ===== DECODE =====
app.post('/api/decode', upload.single('image'), async (req, res) => {
  try {
    const { passphrase } = req.body;
    const file = req.file;

    if (!file) return res.status(400).json({ error: 'No image uploaded.' });
    if (!passphrase)
      return res.status(400).json({ error: 'Passphrase required.' });

    const image = await Jimp.read(file.path);
    const hiddenBuffer = extractDataFromImage(image);

    let message;
    try {
      message = decryptMessage(hiddenBuffer, passphrase);
    } catch (e) {
      throw new Error('Invalid passphrase or corrupted image.');
    }

    await fs.unlink(file.path);
    res.json({ message });
  } catch (err) {
    console.error('Decode error:', err);
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => console.log(`✅ Secure backend running on http://localhost:${PORT}`));
