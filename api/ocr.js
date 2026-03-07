import vision from '@google-cloud/vision';


const rateLimit = new Map();
const RATE_LIMIT_WINDOW = 60000; 
const MAX_REQUESTS = 10; 

function checkRateLimit(ip) {
  const now = Date.now();
  const record = rateLimit.get(ip);

  if (!record || now - record.timestamp > RATE_LIMIT_WINDOW) {
    rateLimit.set(ip, { timestamp: now, count: 1 });
    return true;
  }

  if (record.count >= MAX_REQUESTS) {
    return false;
  }

  record.count++;
  return true;
}

// Initialize Vision API client with credentials from environment variable
let visionClient;

function getVisionClient() {
  if (!visionClient) {
    const credentials = JSON.parse(process.env.GOOGLE_CREDENTIALS);
    visionClient = new vision.ImageAnnotatorClient({ credentials });
  }
  return visionClient;
}

export const config = {
  api: {
    bodyParser: {
      sizeLimit: '10mb',
    },
  },
};

export default async function handler(req, res) {
  // Get client IP
  const ip = req.headers['x-forwarded-for']?.split(',')[0] || req.socket?.remoteAddress || 'unknown';

  // Check rate limit
  if (!checkRateLimit(ip)) {
    return res.status(429).json({ error: 'Too many requests. Please wait a minute.' });
  }

  
  const allowedOrigins = [
    'https://supp-check.vercel.app',
    'http://localhost:3000',
    'http://localhost:5173',
  ];

  const origin = req.headers.origin;
  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  } else if (!origin) {
    // Allow requests with no origin (like from same domain)
    res.setHeader('Access-Control-Allow-Origin', '*');
  } else {
    return res.status(403).json({ error: 'Forbidden' });
  }

  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { image } = req.body;

    if (!image) {
      return res.status(400).json({ error: 'No image data provided' });
    }

    // Basic validation - must be a base64 image
    if (typeof image !== 'string' || !image.includes('base64')) {
      return res.status(400).json({ error: 'Invalid image format' });
    }

    // Remove data URL prefix if present (e.g., "data:image/jpeg;base64,")
    const base64Data = image.replace(/^data:image\/\w+;base64,/, '');
    const imageBuffer = Buffer.from(base64Data, 'base64');

    // Reject if buffer is too small (likely not a real image)
    if (imageBuffer.length < 1000) {
      return res.status(400).json({ error: 'Image too small' });
    }

    // Call Vision API for text detection
    const client = getVisionClient();
    const [result] = await client.textDetection({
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
}
