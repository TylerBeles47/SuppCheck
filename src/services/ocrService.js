// OCR Service - handles Google Vision API calls via backend
const API_URL = import.meta.env.VITE_OCR_API_URL || '';

class OCRService {
  /**
   * Extract text from an image file using Google Vision API
   * @param {File} imageFile - The image file to process
   * @returns {Promise<string>} - Extracted text from the image
   */
  async extractText(imageFile) {
    try {
      // Create FormData to send the image
      const formData = new FormData();
      formData.append('image', imageFile);

      console.log('Sending image to OCR service:', imageFile.name);

      // Call backend OCR endpoint
      const response = await fetch(`${API_URL}/api/ocr`, {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || 'OCR request failed');
      }

      const data = await response.json();

      if (!data.success) {
        throw new Error('OCR processing failed');
      }

      console.log('OCR Success - Extracted text length:', data.text?.length || 0);

      return {
        text: data.text || '',
        fullText: data.fullText || '',
        blocks: data.blocks || [],
        detectedLanguages: data.detectedLanguages || 'en'
      };

    } catch (error) {
      console.error('OCR Service Error:', error);
      throw new Error(`Failed to extract text from image: ${error.message}`);
    }
  }

  /**
   * Check if the OCR backend is running
   * @returns {Promise<boolean>} - True if backend is healthy
   */
  async checkHealth() {
    try {
      const response = await fetch(`${API_URL}/health`);
      const data = await response.json();
      return data.status === 'OK';
    } catch (error) {
      console.error('Backend health check failed:', error);
      return false;
    }
  }
}

export default new OCRService();
