const ytDlp = require('yt-dlp-exec');
const XLSX = require('xlsx');
const axios = require('axios');
const videoStore = require('./video-store.service');

class VideoService {
  normalizeAuthorizationHeader(input) {
    const value = String(input || '').trim();
    if (!value) {
      return '';
    }

    if (/^Bearer\s+/i.test(value)) {
      return value;
    }

    return `Bearer ${value}`;
  }

  extractJsonObject(text) {
    const raw = String(text || '').trim();
    if (!raw) {
      return null;
    }

    const first = raw.indexOf('{');
    const last = raw.lastIndexOf('}');
    if (first === -1 || last === -1 || last <= first) {
      return null;
    }

    const candidate = raw.slice(first, last + 1);
    try {
      return JSON.parse(candidate);
    } catch (error) {
      return null;
    }
  }

  async generateVideoHubText(video) {
    const apiUrl = String(process.env.CHAT_API_URL || '').trim();
    const apiKey = String(process.env.CHAT_API_KEY || '').trim();
    const model = String(process.env.CHAT_MODEL || '').trim();

    const fallbackTitle = String(video.title || 'Video').trim() || 'Video';
    const thumbnailUrl = String(video.thumbnail || '').trim();
    const sourceUrl = String(video.url || '').trim();

    if (!apiUrl || !apiKey || !model) {
      const message = 'CHAT API chưa cấu hình đủ CHAT_API_URL, CHAT_API_KEY hoặc CHAT_MODEL.';
      console.error(`[CHATBOT][ERROR] ${message}`);
      throw new Error(message);
    }

    const endpoint = `${apiUrl.replace(/\/+$/, '')}/chat/completions`;
    const prompt = [
      'Hay tao title va description ngan gon chi dua tren noi dung hinh anh duoc cung cap.',
      'Khong duoc dua vao tieu de goc, URL hoac thong tin ngoai hinh anh de suy dien.',
      'Tra ve dung JSON khong them chu nao khac voi 2 truong: title, description.',
      `Thumbnail URL: ${thumbnailUrl || 'N/A'}`,
      'Yeu cau: title <= 80 ky tu, description <= 180 ky tu, tieng Viet tu nhien, mo ta dung nhung gi thay trong anh.',
    ].join('\n');

    const basePayload = {
      model,
      temperature: 0.7,
      response_format: { type: 'json_object' },
    };

    const requestConfig = {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      timeout: 30000,
    };

    const textOnlyMessages = [
      {
        role: 'system',
        content: 'Ban la tro ly viet noi dung ngan gon cho video.',
      },
      {
        role: 'user',
        content: prompt,
      },
    ];

    const visionMessages = thumbnailUrl
      ? [
        {
          role: 'system',
          content: 'Ban la tro ly viet noi dung ngan gon cho video.',
        },
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: prompt,
            },
            {
              type: 'image_url',
              image_url: {
                url: thumbnailUrl,
              },
            },
          ],
        },
      ]
      : textOnlyMessages;

    let response;
    let usedVision = false;

    try {
      if (thumbnailUrl) {
        usedVision = true;
      }
      response = await axios.post(
        endpoint,
        {
          ...basePayload,
          messages: visionMessages,
        },
        requestConfig
      );
    } catch (visionError) {
      if (thumbnailUrl) {
        const statusCode = visionError && visionError.response ? visionError.response.status : 'N/A';
        console.error(`[CHATBOT][WARN] Vision mode lỗi cho ${sourceUrl || 'unknown-url'} | status=${statusCode} | fallback text-only`);
      }

      try {
        usedVision = false;
        response = await axios.post(
          endpoint,
          {
            ...basePayload,
            messages: textOnlyMessages,
          },
          requestConfig
        );
      } catch (textError) {
        const statusCode = textError && textError.response ? textError.response.status : 'N/A';
        const apiMessage = textError && textError.response && textError.response.data
          ? JSON.stringify(textError.response.data).slice(0, 500)
          : textError.message;
        console.error(`[CHATBOT][ERROR] Gọi API thất bại cho ${sourceUrl || 'unknown-url'} | status=${statusCode} | ${apiMessage}`);
        throw new Error(`Chatbot API lỗi: ${apiMessage}`);
      }
    }

    const content = response && response.data && response.data.choices && response.data.choices[0]
      && response.data.choices[0].message ? response.data.choices[0].message.content : '';

    const parsed = this.extractJsonObject(content);
    const title = parsed && parsed.title ? String(parsed.title).trim() : '';
    const description = parsed && parsed.description ? String(parsed.description).trim() : '';

    if (!title || !description) {
      console.error(`[CHATBOT][ERROR] Response JSON không hợp lệ cho ${sourceUrl || 'unknown-url'} | raw=${String(content || '').slice(0, 500)}`);
      throw new Error('Chatbot API không trả về đủ title/description hợp lệ.');
    }

    console.log(`[CHATBOT][OK] Gen content thành công cho ${sourceUrl || fallbackTitle} | mode=${usedVision ? 'vision' : 'text'}`);

    return {
      title,
      description,
    };
  }

  async uploadSingleVideoToVideoHub(videoUrl, generatedText, authorization, downloadInfo = null) {
    const uploadEndpoint = 'http://160.191.245.227:8000/crawler/api/v1/video-hub/upload';

    const doUpload = async (form) => {
      const response = await fetch(uploadEndpoint, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          Authorization: authorization,
        },
        body: form,
      });

      let payload = null;
      try {
        payload = await response.json();
      } catch (error) {
        payload = null;
      }

      if (!response.ok) {
        const message = payload && payload.message
          ? payload.message
          : `Upload that bai (${response.status})`;
        throw new Error(message);
      }

      return payload;
    };

    const form = new FormData();
    form.append('video_url', videoUrl);
    form.append('title', generatedText.title || 'Video');
    form.append('description', generatedText.description || 'Uploaded from crawler');
    form.append('run_ai', 'true');

    try {
      return await doUpload(form);
    } catch (firstError) {
      const fallbackForm = new FormData();
      fallbackForm.append('video_url', videoUrl);
      fallbackForm.append('title', generatedText.title || 'Video');
      fallbackForm.append('description', generatedText.description || 'Uploaded from crawler');
      fallbackForm.append('run_ai', 'true');

      const headers = downloadInfo && downloadInfo.headers ? downloadInfo.headers : {};
      const ext = downloadInfo && downloadInfo.ext ? String(downloadInfo.ext) : 'mp4';

      const videoRes = await fetch(videoUrl, {
        method: 'GET',
        headers,
      });

      if (!videoRes.ok) {
        throw new Error(`${firstError.message} | Khong the tai file video fallback (${videoRes.status})`);
      }

      const fileBuffer = await videoRes.arrayBuffer();
      const contentType = videoRes.headers.get('content-type') || 'application/octet-stream';
      const fileBlob = new Blob([fileBuffer], { type: contentType });
      fallbackForm.append('file', fileBlob, `video-${Date.now()}.${ext}`);

      return doUpload(fallbackForm);
    }
  }

  async pushFacebookReelsToVideoHub(videos = [], options = {}) {
    const safeVideos = Array.isArray(videos)
      ? videos
        .map((item) => ({
          url: String(item && item.url ? item.url : '').trim(),
          title: String(item && item.title ? item.title : '').trim(),
          thumbnail: String(item && item.thumbnail ? item.thumbnail : '').trim(),
        }))
        .filter((item) => item.url)
      : [];

    if (safeVideos.length === 0) {
      throw new Error('Danh sach videos khong hop le.');
    }

    const cookie = String(options.cookie || '').trim();
    const profileUrl = String(options.profileUrl || '').trim();
    const authorization = this.normalizeAuthorizationHeader(options.authorization || '');

    if (!authorization) {
      throw new Error('Thieu authorization de goi Video Hub.');
    }

    const success = [];
    const failed = [];
    const skipped = [];

    for (let i = 0; i < safeVideos.length; i += 1) {
      const item = safeVideos[i];

      if (videoStore.isUploadSuccess(item.url)) {
        skipped.push({
          index: i + 1,
          source_url: item.url,
          reason: 'already_uploaded',
        });
        continue;
      }

      videoStore.markUploadPending(profileUrl, item);

      try {
        const downloadInfo = await this.getBestDownloadUrl(item.url, cookie);
        const videoUrl = downloadInfo && downloadInfo.url ? String(downloadInfo.url).trim() : '';
        if (!videoUrl) {
          throw new Error('Khong lay duoc video_url tu API download.');
        }

        let thumbnailUrl = item.thumbnail;
        let sourceTitle = item.title || downloadInfo.title || '';
        if (!thumbnailUrl || !sourceTitle) {
          try {
            const metadata = await this.getVideoMetadata(item.url, cookie);
            if (!thumbnailUrl) {
              thumbnailUrl = String(metadata && metadata.thumbnail ? metadata.thumbnail : '').trim();
            }
            if (!sourceTitle) {
              sourceTitle = String(metadata && metadata.title ? metadata.title : '').trim();
            }
          } catch (metadataError) {
          }
        }

        const generatedText = await this.generateVideoHubText({
          url: item.url,
          title: sourceTitle,
          thumbnail: thumbnailUrl,
        });

        const uploadResult = await this.uploadSingleVideoToVideoHub(videoUrl, generatedText, authorization, downloadInfo);
        videoStore.markUploadSuccess(item, uploadResult);
        success.push({
          index: i + 1,
          source_url: item.url,
          url: videoUrl,
          title: generatedText.title,
          description: generatedText.description,
          upload_result: uploadResult,
        });
      } catch (error) {
        videoStore.markUploadFailed(item, error.message || 'Loi khong xac dinh.');
        failed.push({
          index: i + 1,
          source_url: item.url,
          url: item.url,
          stage: 'upload',
          message: error.message || 'Loi khong xac dinh.',
        });
      }
    }

    return {
      total: safeVideos.length,
      success_count: success.length,
      failed_count: failed.length,
      skipped_count: skipped.length,
      success,
      failed,
      skipped,
    };
  }

  normalizeFacebookReelsUrl(inputUrl) {
    const raw = String(inputUrl || '').trim();
    if (!raw) {
      return raw;
    }

    try {
      const parsed = new URL(raw);
      const host = parsed.hostname.toLowerCase();

      if (!host.includes('facebook.com')) {
        return raw;
      }

      const sk = (parsed.searchParams.get('sk') || '').toLowerCase();
      if (sk === 'reels_tab') {
        if (/\/profile\.php$/i.test(parsed.pathname)) {
          return parsed.toString();
        }

        parsed.searchParams.delete('sk');
        if (!/\/reels\/?$/i.test(parsed.pathname)) {
          if (parsed.pathname === '/' || parsed.pathname === '') {
            const id = parsed.searchParams.get('id');
            if (id) {
              parsed.pathname = '/profile.php';
              parsed.searchParams.set('id', id);
              parsed.searchParams.set('sk', 'reels_tab');
              return parsed.toString();
            }
          }

          if (parsed.pathname.endsWith('/')) {
            parsed.pathname = `${parsed.pathname}reels/`;
          } else {
            parsed.pathname = `${parsed.pathname}/reels/`;
          }
        }

        return parsed.toString();
      }

      return raw;
    } catch (error) {
      return raw;
    }
  }

  appendReelLinksFromText(text, reelLinks) {
    if (!text) {
      return;
    }

    const patterns = [
      /https:\/\/www\.facebook\.com\/reel\/(\d{8,20})/gi,
      /https:\\\/\\\/www\.facebook\.com\\\/reel\\\/(\d{8,20})/gi,
      /\/reel\/(\d{8,20})/gi,
    ];

    patterns.forEach((pattern) => {
      let match = pattern.exec(text);
      while (match) {
        if (match[1]) {
          reelLinks.add(`https://www.facebook.com/reel/${match[1]}`);
        }
        match = pattern.exec(text);
      }
    });
  }

  normalizeCookieString(cookie) {
    return String(cookie || '')
      .replace(/\r?\n/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  safeDecodeCookieValue(value) {
    try {
      return decodeURIComponent(value);
    } catch (error) {
      return value;
    }
  }

  buildYtDlpOptions(baseOptions = {}, cookie = '') {
    const cookiePairs = this.parseCookiePairs(cookie);
    if (cookiePairs.length === 0) {
      return baseOptions;
    }

    const cookieHeader = cookiePairs
      .map((cookieItem) => `${cookieItem.name}=${cookieItem.value}`)
      .join('; ');

    return {
      ...baseOptions,
      addHeader: [`Cookie: ${cookieHeader}`],
    };
  }

  parseCookiePairs(cookie) {
    const normalizedCookie = this.normalizeCookieString(cookie);
    if (!normalizedCookie) {
      return [];
    }

    return normalizedCookie
      .split(';')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const firstEqual = part.indexOf('=');
        if (firstEqual <= 0) {
          return null;
        }

        const name = part.slice(0, firstEqual).trim();
        const value = this.safeDecodeCookieValue(part.slice(firstEqual + 1).trim());
        if (!name || !value) {
          return null;
        }

        return {
          name,
          value,
        };
      })
      .filter(Boolean);
  }

  async buildFacebookReelsCaptionsExcel(urls = [], cookie = '') {
    const safeUrls = Array.isArray(urls)
      ? urls.map((url) => String(url || '').trim()).filter((url) => url)
      : [];

    const rows = [];

    for (let i = 0; i < safeUrls.length; i += 1) {
      const reelUrl = safeUrls[i];

      try {
        const metadata = await this.getVideoMetadata(reelUrl, cookie);
        rows.push({
          STT: i + 1,
          Reel_URL: reelUrl,
          Title: metadata.title || '',
          Caption: metadata.description || metadata.title || '',
          Author: metadata.author || '',
          Upload_Date: metadata.upload_date || '',
        });
      } catch (error) {
        rows.push({
          STT: i + 1,
          Reel_URL: reelUrl,
          Title: '',
          Caption: '',
          Author: '',
          Upload_Date: '',
        });
      }
    }

    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'captions');

    return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
  }

  async extractFacebookReelLinksByBrowser(profileReelsUrl, limit, cookie = '') {
    const puppeteer = require('puppeteer');
    const browser = await puppeteer.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });

    try {
      const page = await browser.newPage();
      await page.setUserAgent(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
      );

      const cookiePairs = this.parseCookiePairs(cookie);
      if (cookiePairs.length > 0) {
        const pageCookies = cookiePairs.map((cookieItem) => ({
          name: cookieItem.name,
          value: cookieItem.value,
          domain: '.facebook.com',
          path: '/',
          httpOnly: false,
          secure: true,
        }));
        await page.setCookie(...pageCookies);
      }

      const normalizedUrl = this.normalizeFacebookReelsUrl(profileReelsUrl);
      const reelLinks = new Set();

      page.on('response', async (response) => {
        try {
          const reqUrl = response.url();
          if (!/facebook\.com/i.test(reqUrl) || !/graphql|reel|video|short/i.test(reqUrl)) {
            return;
          }

          const text = await response.text();
          this.appendReelLinksFromText(text, reelLinks);
        } catch (error) {
        }
      });

      await page.goto(normalizedUrl, {
        waitUntil: 'networkidle2',
        timeout: 120000,
      });

      const maxScrollRound = Math.min(Math.max(limit * 3, 30), 220);
      let stagnantRounds = 0;

      for (let i = 0; i < maxScrollRound && reelLinks.size < limit && stagnantRounds < 20; i += 1) {
        const previousSize = reelLinks.size;
        const hrefs = await page.$$eval('a', (anchors) =>
          anchors.map((anchor) => anchor.href).filter(Boolean)
        );

        hrefs.forEach((href) => {
          const match = href.match(/facebook\.com\/reel\/(\d+)/i);
          if (match && match[1]) {
            reelLinks.add(`https://www.facebook.com/reel/${match[1]}`);
          }
        });

        const html = await page.content();
        this.appendReelLinksFromText(html, reelLinks);

        if (reelLinks.size >= limit) {
          break;
        }

        if (reelLinks.size === previousSize) {
          stagnantRounds += 1;
        } else {
          stagnantRounds = 0;
        }

        await page.evaluate(() => {
          const doc = document.scrollingElement || document.documentElement;
          const candidates = Array.from(document.querySelectorAll('*')).filter((el) => {
            try {
              return el.scrollHeight - el.clientHeight > 200 && el.clientHeight > 200;
            } catch (error) {
              return false;
            }
          });

          if (candidates.length > 0) {
            candidates.sort((a, b) => (b.scrollHeight - b.clientHeight) - (a.scrollHeight - a.clientHeight));
            candidates[0].scrollBy(0, Math.max(600, window.innerHeight * 0.9));
          } else {
            doc.scrollBy(0, Math.max(600, window.innerHeight * 0.9));
          }
        });

        await new Promise((resolve) => setTimeout(resolve, 1000));
      }

      return Array.from(reelLinks).slice(0, limit);
    } finally {
      await browser.close();
    }
  }

  /**
   * Lấy danh sách link reel từ trang profile Facebook
   * @param {string} profileReelsUrl - URL dạng .../reels/
   * @param {number} limit - Số lượng link reel cần lấy
   * @returns {Promise<string[]>} Danh sách link reel dạng https://www.facebook.com/reel/{id}
   */
  async getFacebookReelLinks(profileReelsUrl, limit = 10, cookie = '', options = {}) {
    const safeLimit = Math.min(Math.max(Number(limit) || 10, 1), 100);
    const targetFetchLimit = Math.min(Math.max((safeLimit * 4), safeLimit + 20), 500);
    const normalizedUrl = this.normalizeFacebookReelsUrl(profileReelsUrl);
    const excludeUploaded = options.excludeUploaded !== false;
    const runId = videoStore.createCrawlRun(normalizedUrl, safeLimit, 'facebook_reels_fetch');

    const finalizeRun = (result, extraStats = {}) => {
      videoStore.finishCrawlRun(runId, {
        fetched_count: result && Number.isFinite(result.fetched_count) ? result.fetched_count : 0,
        discovered_count: result && Number.isFinite(result.fetched_count) ? result.fetched_count : 0,
        skipped_uploaded_count: result && Array.isArray(result.skipped_uploaded)
          ? result.skipped_uploaded.length
          : 0,
        eligible_count: result && Array.isArray(result.links) ? result.links.length : 0,
        uploaded_success_count: Number(extraStats.uploaded_success_count) || 0,
        uploaded_failed_count: Number(extraStats.uploaded_failed_count) || 0,
      });

      return result;
    };

    const formatResult = (links, skippedUploaded = [], fetchedCount = null) => ({
      links: Array.isArray(links) ? links.slice(0, safeLimit) : [],
      skipped_uploaded: Array.isArray(skippedUploaded) ? skippedUploaded : [],
      fetched_count: Number.isFinite(fetchedCount) ? fetchedCount : (Array.isArray(links) ? links.length : 0),
      eligible_count: Array.isArray(links) ? links.length : 0,
    });

    const filterWithStore = (rawLinks) => {
      if (!Array.isArray(rawLinks) || rawLinks.length === 0) {
        return formatResult([], [], 0);
      }

      if (!excludeUploaded) {
        videoStore.upsertDiscoveredVideos(normalizedUrl, rawLinks.map((url) => ({ url })));
        return formatResult(rawLinks, [], rawLinks.length);
      }

      const pickResult = videoStore.pickEligibleVideos(
        normalizedUrl,
        rawLinks.map((url) => ({ url })),
        safeLimit
      );

      return formatResult(
        pickResult.links,
        pickResult.skippedUploaded,
        pickResult.fetched_count
      );
    };

    try {
      const info = await ytDlp(normalizedUrl, this.buildYtDlpOptions({
        dumpSingleJson: true,
        flatPlaylist: true,
        playlistEnd: targetFetchLimit,
        noWarnings: true,
        noCheckCertificate: true,
      }, cookie));

      const entries = Array.isArray(info.entries) ? info.entries : [];
      const reelLinks = [];

      for (const entry of entries) {
        if (reelLinks.length >= targetFetchLimit) {
          break;
        }

        const id = entry && entry.id ? String(entry.id).trim() : '';
        const webpageUrl = entry && entry.webpage_url ? String(entry.webpage_url) : '';
        const entryUrl = entry && entry.url ? String(entry.url) : '';

        let reelUrl = '';

        if (id) {
          reelUrl = `https://www.facebook.com/reel/${id}`;
        } else if (/facebook\.com\/reel\//i.test(webpageUrl)) {
          reelUrl = webpageUrl;
        } else if (/facebook\.com\/reel\//i.test(entryUrl)) {
          reelUrl = entryUrl;
        }

        if (reelUrl && !reelLinks.includes(reelUrl)) {
          reelLinks.push(reelUrl);
        }
      }

      const filteredFromYtDlp = filterWithStore(reelLinks);
      if (filteredFromYtDlp.links.length >= safeLimit) {
        return finalizeRun(filteredFromYtDlp);
      }

      let mergedLinks = reelLinks.slice(0, targetFetchLimit);

      if (mergedLinks.length < targetFetchLimit || filteredFromYtDlp.links.length < safeLimit) {
        const browserLinks = await this.extractFacebookReelLinksByBrowser(normalizedUrl, targetFetchLimit, cookie);
        browserLinks.forEach((link) => {
          if (mergedLinks.length < targetFetchLimit && !mergedLinks.includes(link)) {
            mergedLinks.push(link);
          }
        });
      }

      if (mergedLinks.length > 0) {
        return finalizeRun(filterWithStore(mergedLinks));
      }

      throw new Error('Không tìm thấy reel nào từ profile Facebook này.');
    } catch (error) {
      console.error('Lỗi khi lấy danh sách reel Facebook:', error.message);

      try {
        const browserLinks = await this.extractFacebookReelLinksByBrowser(normalizedUrl, targetFetchLimit, cookie);
        if (browserLinks.length > 0) {
          return finalizeRun(filterWithStore(browserLinks));
        }
      } catch (browserError) {
        console.error('Fallback browser thất bại:', browserError.message);
      }

      if (error.message.includes('Unsupported URL')) {
        videoStore.finishCrawlRun(runId, {
          fetched_count: 0,
          discovered_count: 0,
          skipped_uploaded_count: 0,
          eligible_count: 0,
          uploaded_success_count: 0,
          uploaded_failed_count: 0,
        });
        throw new Error('Facebook đã chặn chế độ crawl trực tiếp với URL này. Vui lòng thử lại sau.');
      }

      videoStore.finishCrawlRun(runId, {
        fetched_count: 0,
        discovered_count: 0,
        skipped_uploaded_count: 0,
        eligible_count: 0,
        uploaded_success_count: 0,
        uploaded_failed_count: 0,
      });
      throw new Error('Không thể lấy danh sách reel từ profile Facebook này.');
    }
  }

  /**
   * Lấy metadata của video từ url
   * @param {string} url - URL của video cần crawl
   * @returns {Promise<Object>} Metadata đã được parse và map lại
   */
  async getVideoMetadata(url, cookie = '') {
    try {
      // Gọi yt-dlp với cờ --dump-json để lấy thông tin dưới dạng JSON
      const info = await ytDlp(url, this.buildYtDlpOptions({
        dumpJson: true,
        noWarnings: true,
        noCallHome: true,
        noCheckCertificate: true,
        preferFreeFormats: true,
        youtubeSkipDashManifest: true,
      }, cookie));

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
      if (error.message.includes('IP address is blocked')) {
        throw new Error('TikTok đang chặn địa chỉ IP của máy chủ này lướt xem nội dung.');
      }
      if (error.message.includes('Unsupported URL')) {
        throw new Error('Đường link không được hỗ trợ (có thể đây là bài đăng Ảnh dạng Slide, yt-dlp hiện tại chưa hỗ trợ lấy loại này).');
      }
      throw new Error('Không thể lấy metadata từ URL này. URL có thể sai hoặc không được hỗ trợ.');
    }
  }

  /**
   * Trả về best format url để truyền thẳng cho client tải
   */
  async getBestDownloadUrl(url, cookie = '') {
    try {
       // Sử dụng -f best / bestvideo+bestaudio để lấy định dạng tốt nhất
       const info = await ytDlp(url, this.buildYtDlpOptions({
        dumpJson: true,
        format: 'best', // Tải định dạng đã merge sẵn audio và video
        noWarnings: true,
      }, cookie));

      return {
        title: info.title,
        ext: info.ext,
        url: info.url, // URL tải trực tiếp
        headers: info.http_headers || {} // Thêm headers để client/server dùng khi tải
      };
    } catch (error) {
       console.error('Lỗi khi get download url:', error.message);
       if (error.message.includes('IP address is blocked')) {
          throw new Error('TikTok đang chặn địa chỉ IP của máy chủ này lướt xem nội dung.');
       }
       if (error.message.includes('Unsupported URL')) {
          throw new Error('Đường link không được hỗ trợ (có thể đây là bài đăng Ảnh dạng Slide, yt-dlp hiện tại chưa hỗ trợ tải loại này).');
       }
       throw new Error('Không thể lấy link tải trực tiếp. Link có thể đã hỏng hoặc không hỗ trợ.');
    }
  }
}

module.exports = new VideoService();
