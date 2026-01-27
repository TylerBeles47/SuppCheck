import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import multer from 'multer';
import vision from '@google-cloud/vision';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3001;

// Configure multer for handling file uploads in memory
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024 // 10MB limit
  }
});

// Enable CORS for frontend (allow local network access for mobile testing)
app.use(cors({
  origin: true, // Allow all origins on local network
  credentials: true
}));

app.use(express.json());

// Initialize Vision API client
// The client will automatically use GOOGLE_APPLICATION_CREDENTIALS env variable
const visionClient = new vision.ImageAnnotatorClient();

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ status: 'OK', message: 'Server is running' });
});

// OCR endpoint - extracts text from uploaded image
app.post('/api/ocr', upload.single('image'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No image file provided' });
    }

    console.log('Processing OCR request for file:', req.file.originalname);

    // Prepare the image for Vision API
    const imageBuffer = req.file.buffer;

    // Call Vision API for text detection
    const [result] = await visionClient.textDetection({
      image: { content: imageBuffer }
    });

    const detections = result.textAnnotations;

    if (!detections || detections.length === 0) {
      return res.json({
        success: true,
        text: '',
        fullText: '',
        blocks: []
      });
    }

    // The first annotation contains the entire detected text
    const fullText = detections[0]?.description || '';

    // Extract individual text blocks (skip first one as it's the full text)
    const blocks = detections.slice(1).map(text => ({
      description: text.description,
      confidence: text.confidence,
      bounds: text.boundingPoly
    }));

    console.log('OCR Success - Extracted text length:', fullText.length);

    res.json({
      success: true,
      text: fullText,
      fullText: fullText,
      blocks: blocks,
      detectedLanguages: result.textAnnotations[0]?.locale || 'en'
    });

  } catch (error) {
    console.error('OCR Error:', error);
    res.status(500).json({
      error: 'Failed to process image',
      message: error.message
    });
  }
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('Server Error:', err);
  res.status(500).json({
    error: 'Internal server error',
    message: err.message
  });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 SuppleSafe OCR Server running on http://localhost:${PORT}`);
  console.log(`📱 Network access: http://192.168.1.237:${PORT}`);
  console.log(`📷 Vision API ready for text detection`);
  console.log(`🔑 Using service account from: ${process.env.GOOGLE_APPLICATION_CREDENTIALS || 'default credentials'}`);
});
