const videoService = require('../services/video.service');
const videoStore = require('../services/video-store.service');
const axios = require('axios');

class VideoController {
  /**
   * Controller API đẩy danh sách reel lên Video Hub
   */
  async pushFacebookReelsToVideoHub(req, res) {
    try {
      const { videos, cookie, authorization, profileUrl } = req.body;

      if (!Array.isArray(videos) || videos.length === 0) {
        return res.status(400).json({
          status: 'error',
          message: 'Trường videos là bắt buộc và phải là mảng không rỗng.',
        });
      }

      const safeAuthorization = String(authorization || '').trim();
      if (!safeAuthorization) {
        return res.status(400).json({
          status: 'error',
          message: 'Trường authorization là bắt buộc.',
        });
      }

      const result = await videoService.pushFacebookReelsToVideoHub(videos, {
        cookie: cookie || '',
        authorization: safeAuthorization,
        profileUrl: profileUrl || '',
      });

      return res.status(200).json({
        status: 'success',
        data: result,
      });
    } catch (error) {
      return res.status(500).json({
        status: 'error',
        message: error.message || 'Lỗi hệ thống ngoài dự kiến.',
      });
    }
  }

  /**
   * Controller API xuất file excel caption từ danh sách reel
   */
  async exportFacebookReelsCaptionsExcel(req, res) {
    try {
      const { urls, cookie } = req.body;

      if (!Array.isArray(urls) || urls.length === 0) {
        return res.status(400).json({
          status: 'error',
          message: 'Trường urls là bắt buộc và phải là mảng không rỗng.',
        });
      }

      const excelBuffer = await videoService.buildFacebookReelsCaptionsExcel(urls, cookie || '');
      const filename = `facebook-reels-captions-${Date.now()}.xlsx`;

      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      return res.status(200).send(excelBuffer);
    } catch (error) {
      return res.status(500).json({
        status: 'error',
        message: error.message || 'Lỗi hệ thống ngoài dự kiến.',
      });
    }
  }

  /**
   * Controller API lấy danh sách reel từ profile Facebook
   */
  async getFacebookReelLinks(req, res) {
    try {
      const { profileUrl, limit, cookie, excludeUploaded } = req.body;

      if (!profileUrl) {
        return res.status(400).json({
          status: 'error',
          message: 'Trường profileUrl là bắt buộc.',
        });
      }

      const parsedLimit = Number(limit);
      const safeLimit = Number.isFinite(parsedLimit) ? Math.min(Math.max(Math.floor(parsedLimit), 1), 100) : 10;

      const reelPayload = await videoService.getFacebookReelLinks(profileUrl, safeLimit, cookie || '', {
        excludeUploaded: excludeUploaded !== false,
      });

      const links = reelPayload && Array.isArray(reelPayload.links) ? reelPayload.links : [];
      const skippedUploaded = reelPayload && Array.isArray(reelPayload.skipped_uploaded)
        ? reelPayload.skipped_uploaded
        : [];

      return res.status(200).json({
        status: 'success',
        data: {
          profileUrl,
          requested: safeLimit,
          total: links.length,
          links,
          skipped_uploaded_count: skippedUploaded.length,
          skipped_uploaded: skippedUploaded,
          fetched_count: reelPayload && Number.isFinite(reelPayload.fetched_count)
            ? reelPayload.fetched_count
            : links.length,
        },
      });
    } catch (error) {
      return res.status(500).json({
        status: 'error',
        message: error.message || 'Lỗi hệ thống ngoài dự kiến.',
      });
    }
  }

  /**
   * Controller API thống kê trạng thái lưu video SQLite
   */
  async getStoreStats(req, res) {
    try {
      const stats = videoStore.getOverviewStats();
      return res.status(200).json({
        status: 'success',
        data: stats,
      });
    } catch (error) {
      return res.status(500).json({
        status: 'error',
        message: error.message || 'Lỗi hệ thống ngoài dự kiến.',
      });
    }
  }

  /**
   * Controller API Metadata
   */
  async getMetadata(req, res) {
    try {
      const { url, cookie } = req.body;

      if (!url) {
        return res.status(400).json({
          status: 'error',
          message: 'Trường url là bắt buộc.',
        });
      }

      const metadata = await videoService.getVideoMetadata(url, cookie || '');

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
      const { url, cookie } = req.body;

      if (!url) {
        return res.status(400).json({
          status: 'error',
          message: 'Trường url là bắt buộc.',
        });
      }

      const downloadInfo = await videoService.getBestDownloadUrl(url, cookie || '');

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

  /**
   * Controller API Streaming Download File
   */
  async downloadVideoFile(req, res) {
    try {
      const bodyUrl = req.body ? req.body.url : null;
      const queryUrl = req.query ? req.query.url : null;
      const bodyCookie = req.body ? req.body.cookie : null;
      const queryCookie = req.query ? req.query.cookie : null;
      const url = bodyUrl || queryUrl;
      const cookie = bodyCookie || queryCookie || '';

      if (!url) {
        return res.status(400).json({
          status: 'error',
          message: 'Trường url là bắt buộc (body hoặc query).',
        });
      }

      // Lấy thông tin download url và headers
      const downloadInfo = await videoService.getBestDownloadUrl(url, cookie);
      
      const fileUrl = downloadInfo.url;
      const headers = downloadInfo.headers || {};
      const ext = downloadInfo.ext || 'mp4';
      
      // Tạo tên file an toàn
      const safeTitle = (downloadInfo.title || 'video').replace(/[/\\?%*:|"<>]/g, '-');
      const filename = `${safeTitle}.${ext}`;

      // Gửi request lấy data stream
      const response = await axios({
        method: 'GET',
        url: fileUrl,
        responseType: 'stream',
        headers: headers,
        timeout: 60000 // 60 seconds
      });

      // Cài đặt header cho response để ép client tải file
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(filename)}"`);
      res.setHeader('Content-Type', response.headers['content-type'] || 'application/octet-stream');
      
      if (response.headers['content-length']) {
        res.setHeader('Content-Length', response.headers['content-length']);
      }

      // Pipe data từ Tiktok (hoặc nguồn) về response của mình
      response.data.pipe(res);

    } catch (error) {
      console.error('Lỗi khi tải file qua axios:', error.message);
      if (!res.headersSent) {
        let errorMessage = error.message || 'Lỗi hệ thống ngoài dự kiến khi tải file.';
        
        // Nếu lỗi do Axios fetch (lỗi từ phía TikTok chặn lúc stream)
        if (error.response) {
          if (error.response.status === 403) {
            errorMessage = 'Bị từ chối truy cập (HTTP 403). Mặc dù đã lấy được link, nhưng TikTok chặn luồng stream tải qua server. Vui lòng tự tải trực tiếp bằng URL ở API /api/v1/video/download hoặc thử với 1 video khác.';
          } else {
            errorMessage = `Lỗi phía nguồn phát video (HTTP ${error.response.status}).`;
          }
        }

        return res.status(500).json({
          status: 'error',
          message: errorMessage,
        });
      }
    }
  }
}

module.exports = new VideoController();
