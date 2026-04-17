const express = require('express');
const router = express.Router();
const videoController = require('../controllers/video.controller');

/**
 * @swagger
 * tags:
 *   name: Video
 *   description: Xử lý crawl thông tin và tải video
 */

/**
 * @swagger
 * /api/v1/video/metadata:
 *   post:
 *     summary: Lấy metadata của video từ Mạng xã hội (Youtube, Tiktok, Facebook, ...)
 *     tags: [Video]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - url
 *             properties:
 *               url:
 *                 type: string
 *                 description: Link định dạng HTTP(s) của video
 *                 example: "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
 *     responses:
 *       200:
 *         description: Trả về cục metadata rần rật.
 *       400:
 *         description: Thiếu tham số truyền vào
 *       500:
 *         description: Lỗi từ máy chủ nội bộ báo về hoặc URL không hỗ trợ
 */
router.post('/metadata', videoController.getMetadata);

/**
 * @swagger
 * /api/v1/video/download:
 *   post:
 *     summary: Lấy link download trực tiếp của Video
 *     tags: [Video]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - url
 *             properties:
 *               url:
 *                 type: string
 *                 description: Link gốc của video
 *                 example: "https://www.tiktok.com/@tiktok/video/7106594312292453678"
 *     responses:
 *       200:
 *         description: Trả về link download trực tiếp, headers và tên gợi ý.
 *       400:
 *         description: Lỗi do người dùng truyền thiếu URL
 *       500:
 *         description: Lỗi máy chủ
 *  
 */
router.post('/download', videoController.getDownloadLink);

/**
 * @swagger
 * /api/v1/video/download-file:
 *   post:
 *     summary: Tải trực tiếp file Video về máy
 *     tags: [Video]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - url
 *             properties:
 *               url:
 *                 type: string
 *                 description: Link gốc của video
 *                 example: "https://www.tiktok.com/@tiktok/video/7106594312292453678"
 *     responses:
 *       200:
 *         description: Trả về stream data cục file video.
 *         content:
 *           application/octet-stream:
 *             schema:
 *               type: string
 *               format: binary
 *       400:
 *         description: Lỗi do người dùng truyền thiếu URL
 *       500:
 *         description: Lỗi máy chủ
 */
router.post('/download-file', videoController.downloadVideoFile);
router.get('/download-file', videoController.downloadVideoFile);

/**
 * @swagger
 * /api/v1/video/facebook/reels:
 *   post:
 *     summary: Lấy danh sách link reel từ profile Facebook
 *     tags: [Video]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - profileUrl
 *             properties:
 *               profileUrl:
 *                 type: string
 *                 description: Link profile dạng reels của Facebook
 *                 example: "https://www.facebook.com/NhiVlogs/reels/"
 *               limit:
 *                 type: integer
 *                 description: Số lượng reel muốn lấy (1-100)
 *                 example: 5
 *     responses:
 *       200:
 *         description: Trả về danh sách link reel theo số lượng yêu cầu.
 *       400:
 *         description: Thiếu profileUrl hoặc dữ liệu truyền vào không hợp lệ.
 *       500:
 *         description: Lỗi máy chủ hoặc không lấy được dữ liệu từ Facebook.
 */
router.post('/facebook/reels', videoController.getFacebookReelLinks);

/**
 * @swagger
 * /api/v1/video/facebook/reels/captions-excel:
 *   post:
 *     summary: Xuất file excel caption từ danh sách reel
 *     tags: [Video]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - urls
 *             properties:
 *               urls:
 *                 type: array
 *                 items:
 *                   type: string
 *                 example:
 *                   - "https://www.facebook.com/reel/1462862641977267"
 *     responses:
 *       200:
 *         description: Trả về file excel chứa caption các reel.
 *       400:
 *         description: Thiếu urls hoặc urls không hợp lệ.
 *       500:
 *         description: Lỗi máy chủ.
 */
router.post('/facebook/reels/captions-excel', videoController.exportFacebookReelsCaptionsExcel);

/**
 * @swagger
 * /api/v1/video/facebook/reels/push-video-hub:
 *   post:
 *     summary: Đẩy lần lượt danh sách reel lên Video Hub
 *     tags: [Video]
 */
router.post('/facebook/reels/push-video-hub', videoController.pushFacebookReelsToVideoHub);

/**
 * @swagger
 * /api/v1/video/store/stats:
 *   get:
 *     summary: Lấy thống kê trạng thái lưu video trong SQLite
 *     tags: [Video]
 *     responses:
 *       200:
 *         description: Trả về thống kê tổng quan và các lần crawl gần nhất.
 */
router.get('/store/stats', videoController.getStoreStats);

module.exports = router;
