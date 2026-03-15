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
 *         description: Trả về link download trực tiếp cùng với tên gợi ý.
 *       400:
 *         description: Lỗi do người dùng truyền thiếu URL
 *       500:
 *         description: Lỗi máy chủ
 */
router.post('/download', videoController.getDownloadLink);

module.exports = router;
