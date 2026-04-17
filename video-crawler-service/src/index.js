const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const swaggerUi = require('swagger-ui-express');
const path = require('path');

// Khởi tạo các biến môi trường
dotenv.config();

const swaggerSpecs = require('./swagger/swagger');
const videoRoutes = require('./routes/video.routes');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, '..', 'public')));

// Cấu hình Swagger UI (Chỉ cần mở http://localhost:PORT/api/docs)
app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpecs));

// Đăng ký các routes
app.use('/api/v1/video', videoRoutes);

// Bắt đầu chạy server
app.listen(PORT, () => {
  console.log(`🚀 Video Crawler Microservice is running on port ${PORT}`);
  console.log(`📚 Swagger documentation is available at http://localhost:${PORT}/api/docs`);
});
