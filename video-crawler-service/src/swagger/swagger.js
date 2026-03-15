const swaggerJsdoc = require('swagger-jsdoc');

const options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'Video Crawler Microservice API',
      version: '1.0.0',
      description: 'API để lấy metadata và tải video từ các trang mạng xã hội (Youtube, Facebook, Tiktok...)',
    },
    servers: [
      {
        url: 'http://localhost:3000',
        description: 'Local server',
      },
    ],
  },
  apis: ['./src/routes/*.js'], // Đường dẫn tới file định nghĩa API
};

const specs = swaggerJsdoc(options);

module.exports = specs;
