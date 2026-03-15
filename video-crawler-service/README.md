# Video Crawler Microservice 🚀

Dự án Microservice NodeJS cung cấp API giúp thu thập dữ liệu Metadata (tiêu đề, thẻ, người đăng, view, thông tin các định dạng file, thumbnail,...) và trực tiếp tải link Stream cho video từ các nền tảng mạng xã hội phổ biến bao gồm **YouTube**, **TikTok**, **Facebook**, Twitter, v.v.

Mã nguồn được xây dựng trên lõi của dự án mã nguồn mở `yt-dlp` siêu mạnh mẽ và ổn định.

## Tính năng chính
- 📊 **Crawl Metadata**: Lấy đầy đủ các trường dữ liệu và format gọn gàng thành RESTful API.
- 📥 **Get Direct Link**: Phân tích stream định dạng cao nhất, trả về direct url để client/front-end tự stream mà không cần uỷ thác băng thông cho Server API.
- 📖 **Swagger UI Tích hợp**: Giao diện tài liệu API thân thiện, dễ nhìn trực quan ở đường dẫn `/api/docs`.
- ⚡ **Kiến trúc Microservice**: Code phân mảnh theo định tuyến Controller - Service chuyên biệt, dễ dàng maintain và scale-up với Docker.

---

## 🛠️ Yêu cầu hệ thống để chạy
Bắt buộc cần cài đặt hai công cụ lõi để `yt-dlp` hoạt động trơn tru:
1. **[Node.js](https://nodejs.org/)**: Phiên bản 18+ trở lên.
2. **[Python](https://www.python.org/downloads/)**: Bản 3+ trở lên (Yêu cầu bắt buộc để engine crawl Youtube/Tiktok/FB hoạt động).
3. **[FFmpeg](https://ffmpeg.org/download.html)**: Cần thiết để lấy video chất lượng cao kèm tiếng từ Youtube/Tiktok vì thường các nền tảng này tách rời đường hình (video) và tiếng (audio).

---

## 🚀 Hướng dẫn Cài đặt & Chạy thử

**Bước 1:** Clone hoặc tải mã nguồn về.
Mở Terminal/Powershell trong folder gốc dự án:
```bash
cd video-crawler-service
```

**Bước 2:** Cài đặt các gói thư viện
```bash
npm install
```

**Bước 3:** Khởi chạy dự án
```bash
# Lệnh chạy môi trường Develop 
node src/index.js

# Hoặc thiết lập qua nodemon nếu dev:
npx nodemon src/index.js
```
Console sẽ in ra:
> 🚀 Video Crawler Microservice is running on port 3000

---

## 📚 Tài liệu API (Swagger Workspace)
Sau khi Node server chạy, mở trình duyệt truy cập url sau để thấy tài liệu kỹ thuật, cũng như có thể test ngay trên Web:
👉 **[http://localhost:3000/api/docs](http://localhost:3000/api/docs)**

### API Trích xuất link Download trực tiếp
**Method**: `POST`
**URL**: `/api/v1/video/download`

**Request Body (JSON):**
```json
{
  "url": "https://www.youtube.com/watch?v=jNQXAC9IVRw"
}
```

**Response (JSON):**
```json
{
  "status": "success",
  "data": {
    "title": "Me at the zoo",
    "ext": "mp4",
    "url": "https://rr6---sn-qxaeen7l.googlevideo.com/videoplayback?expire=..."
  }
}
```

### API Lấy thông tin Metadata
**Method**: `POST`
**URL**: `/api/v1/video/metadata`

**Phản hồi (JSON):** Trả về đầy đủ mọi thông số như *Title, Mạng xã hội, Author, Thumbnail HD, Thời lượng, Lượt xem,* và tập hợp tất cả các nhánh định dạng video/audio (kèm codec, độ phân giải) có thể tồn tại trên nền tảng nguồn.

---

## Cấu trúc thư mục

```
video-crawler-service/
├── src/                    # Chứa mã nguồn cho ứng dụng Node.js
│   ├── controllers/        # Logical Controllers đón nhận HTTP Request
│   ├── routes/             # Định tuyến Router API 
│   ├── services/           # Xử lý Engine lõi Core. Giao tiếp với yt-dlp.
│   ├── swagger/            # Setup Open API Configuration
│   └── index.js            # Entry pointer khởi chạy Express Server
├── .env                    # Biến file môi trường (PORT, vv)
└── package.json            # Quản lý dependency
```

## Chú ý
Do việc lấy dữ liệu đôi khi bị các trang web như YouTube, TikTok phát hiện chặn Rate Limit. Hãy đảm bảo Server hoặc IP chạy Project này không bị liệt vào danh sách blacklist của Cloudflare/Captcha, hoặc thiết lập thêm tuỳ chọn Proxy Tunnel nếu thực sự scale dự án lên lượng Request khủng.
