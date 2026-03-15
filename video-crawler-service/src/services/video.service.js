const ytDlp = require('yt-dlp-exec');

class VideoService {
  /**
   * Lấy metadata của video từ url
   * @param {string} url - URL của video cần crawl
   * @returns {Promise<Object>} Metadata đã được parse và map lại
   */
  async getVideoMetadata(url) {
    try {
      // Gọi yt-dlp với cờ --dump-json để lấy thông tin dưới dạng JSON
      const info = await ytDlp(url, {
        dumpJson: true,
        noWarnings: true,
        noCallHome: true,
        noCheckCertificate: true,
        preferFreeFormats: true,
        youtubeSkipDashManifest: true,
      });

      // Map lại dữ liệu cho gọn gàng và dễ nhìn
      const mappedData = {
        platform: info.extractor_key, // Nền tảng (Youtube, Tiktok, Facebook...)
        id: info.id,
        title: info.title,
        description: info.description || '',
        author: info.uploader || info.channel || 'Unknown',
        duration_seconds: info.duration,
        view_count: info.view_count || null,
        like_count: info.like_count || null,
        thumbnail: info.thumbnail || (info.thumbnails && info.thumbnails.length > 0 ? info.thumbnails[0].url : null),
        upload_date: info.upload_date, // Format YYYYMMDD
        formats: [],
      };

      // Trích xuất danh sách các định dạng video có thể tải
      if (info.formats && info.formats.length > 0) {
        mappedData.formats = info.formats
          .filter((f) => f.vcodec !== 'none' || f.acodec !== 'none') // Lọc bỏ các format không có hình và tiếng
          .map((f) => ({
            format_id: f.format_id,
            ext: f.ext,
            resolution: f.resolution || (f.width ? `${f.width}x${f.height}` : 'unknown'),
            quality: f.format_note || 'unknown',
            fps: f.fps || null,
            vcodec: f.vcodec,
            acodec: f.acodec,
            filesize: f.filesize, // bytes
            url: f.url, // Link tải trực tiếp
          }))
          // Sắp xếp ưu tiên có hình ảnh (dành cho MP4/WebM)
          .sort((a, b) => (b.height || 0) - (a.height || 0));
      }

      return mappedData;
    } catch (error) {
      console.error('Lỗi khi get video metadata:', error.message);
      throw new Error('Không thể lấy metadata từ URL này. URL có thể sai hoặc không được hỗ trợ.');
    }
  }

  /**
   * Trả về best format url để truyền thẳng cho client tải
   */
  async getBestDownloadUrl(url) {
    try {
       // Sử dụng -f best / bestvideo+bestaudio để lấy định dạng tốt nhất
       const info = await ytDlp(url, {
        dumpJson: true,
        format: 'best', // Tải định dạng đã merge sẵn audio và video
        noWarnings: true,
      });

      return {
        title: info.title,
        ext: info.ext,
        url: info.url // URL tải trực tiếp
      };
    } catch (error) {
       console.error('Lỗi khi get download url:', error.message);
       throw new Error('Không thể lấy link tải trực tiếp.');
    }
  }
}

module.exports = new VideoService();
