// OCR Service - handles Google Vision API calls via backend

class OCRService {
  /**
   * Convert file to base64 string
   */
  fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => resolve(reader.result);
      reader.onerror = (error) => reject(error);
    });
  }

  /**
   * Extract text from an image file using Google Vision API
   * @param {File} imageFile - The image file to process
   * @returns {Promise<string>} - Extracted text from the image
   */
  async extractText(imageFile) {
    try {
      console.log('Sending image to OCR service:', imageFile.name);

      // Convert image to base64
      const base64Image = await this.fileToBase64(imageFile);

      // Call backend OCR endpoint
      const response = await fetch('/api/ocr', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ image: base64Image }),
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
      const response = await fetch('/api/health');
      const data = await response.json();
      return data.status === 'OK';
    } catch (error) {
      console.error('Backend health check failed:', error);
      return false;
    }
  }
}

export default new OCRService();
