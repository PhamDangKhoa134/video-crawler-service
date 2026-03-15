const videoService = require('../services/video.service');

class VideoController {
  /**
   * Controller API Metadata
   */
  async getMetadata(req, res) {
    try {
      const { url } = req.body;

      if (!url) {
        return res.status(400).json({
          status: 'error',
          message: 'Trường url là bắt buộc.',
        });
      }

      const metadata = await videoService.getVideoMetadata(url);

      return res.status(200).json({
        status: 'success',
        data: metadata,
      });
    } catch (error) {
      return res.status(500).json({
        status: 'error',
        message: error.message || 'Lỗi hệ thống ngoài dự kiến.',
      });
    }
  }

  /**
   * Controller API Download URL
   */
  async getDownloadLink(req, res) {
    try {
      const { url } = req.body;

      if (!url) {
        return res.status(400).json({
          status: 'error',
          message: 'Trường url là bắt buộc.',
        });
      }

      const downloadInfo = await videoService.getBestDownloadUrl(url);

      return res.status(200).json({
        status: 'success',
        data: downloadInfo,
      });
    } catch (error) {
        return res.status(500).json({
          status: 'error',
          message: error.message || 'Lỗi hệ thống ngoài dự kiến.',
        });
    }
  }
}

module.exports = new VideoController();
