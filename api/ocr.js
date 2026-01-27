import vision from '@google-cloud/vision';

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
  // Enable CORS
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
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

    // Remove data URL prefix if present (e.g., "data:image/jpeg;base64,")
    const base64Data = image.replace(/^data:image\/\w+;base64,/, '');
    const imageBuffer = Buffer.from(base64Data, 'base64');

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
