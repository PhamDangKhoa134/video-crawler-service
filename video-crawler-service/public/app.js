const form = document.getElementById('reel-form');
const profileInput = document.getElementById('profileUrl');
const limitInput = document.getElementById('limit');
const cookieInput = document.getElementById('cookie');
const submitBtn = document.getElementById('submitBtn');
const downloadAllBtn = document.getElementById('downloadAllBtn');
const downloadCaptionsBtn = document.getElementById('downloadCaptionsBtn');
const pushHubBtn = document.getElementById('pushHubBtn');
const hubAuthPanel = document.getElementById('hubAuthPanel');
const hubAuthInput = document.getElementById('hubAuthInput');
const hubAuthCancelBtn = document.getElementById('hubAuthCancelBtn');
const hubAuthSubmitBtn = document.getElementById('hubAuthSubmitBtn');
const statusEl = document.getElementById('status');
const resultsEl = document.getElementById('results');
const emptyEl = document.getElementById('empty');
let currentItems = [];

function getCookieValue() {
  return (cookieInput && cookieInput.value ? cookieInput.value : '').trim();
}

function setStatus(text, isError = false) {
  statusEl.textContent = text || '';
  statusEl.className = isError ? 'status error' : 'status';
}

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function normalizeFilename(name) {
  return String(name || 'facebook-reel')
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeBearerToken(inputToken) {
  const raw = String(inputToken || '').trim();
  if (!raw) {
    return '';
  }

  if (/^Bearer\s+/i.test(raw)) {
    return raw;
  }

  return `Bearer ${raw}`;
}

async function fetchJson(url, options) {
  const res = await fetch(url, options);
  let payload = null;

  try {
    payload = await res.json();
  } catch (error) {
    payload = null;
  }

  if (!res.ok) {
    const message = payload && payload.message ? payload.message : `Request thất bại (${res.status})`;
    throw new Error(message);
  }

  return payload;
}

async function triggerSingleDownload(item, fallbackTitle) {
  const cookie = getCookieValue();
  const downloadPayload = await fetchJson('/api/v1/video/download', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ url: item.url, cookie }),
  });

  if (!downloadPayload || !downloadPayload.data || !downloadPayload.data.url) {
    throw new Error('Không lấy được link tải xuống.');
  }

  const ext = downloadPayload.data.ext || 'mp4';
  const filename = normalizeFilename(downloadPayload.data.title || fallbackTitle || 'facebook-reel');

  const fileRes = await fetch('/api/v1/video/download-file', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ url: item.url, cookie }),
  });
  if (!fileRes.ok) {
    throw new Error(`Tải file thất bại (${fileRes.status}).`);
  }

  const fileBlob = await fileRes.blob();
  const blobUrl = URL.createObjectURL(fileBlob);

  try {
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = `${filename}.${ext}`;
    a.rel = 'noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}

function createCard(item, index) {
  const card = document.createElement('article');
  card.className = 'card';

  const title = item.title || `Reel #${index + 1}`;
  const thumbnail = item.thumbnail || 'https://placehold.co/800x450?text=No+Thumbnail';

  card.innerHTML = `
    <div class="thumb-wrap">
      <img src="${escapeHtml(thumbnail)}" alt="thumbnail" loading="lazy" />
    </div>
    <div class="content">
      <h3 class="title">${escapeHtml(title)}</h3>
      <p class="meta">${escapeHtml(item.url || '')}</p>
      <div class="actions">
        <a class="btn btn-outline" href="${escapeHtml(item.url)}" target="_blank" rel="noreferrer">Mở link</a>
        <button class="btn btn-download" type="button">Tải xuống</button>
      </div>
    </div>
  `;

  const btnDownload = card.querySelector('.btn-download');
  btnDownload.addEventListener('click', async () => {
    btnDownload.disabled = true;
    const oldText = btnDownload.textContent;
    btnDownload.textContent = 'Đang lấy link...';

    try {
      await triggerSingleDownload(item, title);

      setStatus(`Đang tải: ${title}`);
    } catch (error) {
      setStatus(error.message || 'Không thể tải video.', true);
    } finally {
      btnDownload.disabled = false;
      btnDownload.textContent = oldText;
    }
  });

  return card;
}

async function enrichReelLinks(links) {
  const results = [];
  const cookie = getCookieValue();

  for (let i = 0; i < links.length; i += 1) {
    const url = links[i];

    try {
      const metadataPayload = await fetchJson('/api/v1/video/metadata', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ url, cookie }),
      });

      const md = metadataPayload && metadataPayload.data ? metadataPayload.data : null;
      results.push({
        url,
        title: md && md.title ? md.title : `Reel #${i + 1}`,
        thumbnail: md && md.thumbnail ? md.thumbnail : null,
      });
    } catch (error) {
      results.push({
        url,
        title: `Reel #${i + 1}`,
        thumbnail: null,
      });
    }
  }

  return results;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();

  const profileUrl = profileInput.value.trim();
  const limit = Number(limitInput.value);
  const cookie = getCookieValue();

  if (!profileUrl) {
    setStatus('Bạn cần nhập link profile reels.', true);
    return;
  }

  if (!Number.isFinite(limit) || limit < 1 || limit > 100) {
    setStatus('Số lượng video phải nằm trong khoảng 1-100.', true);
    return;
  }

  submitBtn.disabled = true;
  downloadAllBtn.disabled = true;
  downloadCaptionsBtn.disabled = true;
  pushHubBtn.disabled = true;
  hubAuthPanel.style.display = 'none';
  setStatus('Đang lấy danh sách reels...');
  resultsEl.innerHTML = '';
  emptyEl.style.display = 'none';
  currentItems = [];

  try {
    const reelsPayload = await fetchJson('/api/v1/video/facebook/reels', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        profileUrl,
        limit,
        cookie,
        excludeUploaded: true,
      }),
    });

    const links = reelsPayload && reelsPayload.data && Array.isArray(reelsPayload.data.links)
      ? reelsPayload.data.links
      : [];
    const skippedUploadedCount = reelsPayload && reelsPayload.data
      ? Number(reelsPayload.data.skipped_uploaded_count) || 0
      : 0;

    if (!links.length) {
      if (skippedUploadedCount > 0) {
        setStatus(`Không có reel mới. Đã bỏ qua ${skippedUploadedCount} reel đã đẩy Hub thành công.`);
      } else {
        setStatus('Không tìm thấy reel nào.', true);
      }
      emptyEl.style.display = 'block';
      return;
    }

    if (skippedUploadedCount > 0) {
      setStatus(`Đã lấy ${links.length} reel mới, bỏ qua ${skippedUploadedCount} reel đã đẩy thành công. Đang tải thumbnail...`);
    } else {
      setStatus(`Đã tìm thấy ${links.length} reel. Đang tải thumbnail...`);
    }
    const items = await enrichReelLinks(links);
    currentItems = items;

    resultsEl.innerHTML = '';
    items.forEach((item, index) => {
      resultsEl.appendChild(createCard(item, index));
    });

    downloadAllBtn.disabled = items.length === 0;
    downloadCaptionsBtn.disabled = items.length === 0;
    pushHubBtn.disabled = items.length === 0;

    setStatus(`Hoàn tất: ${items.length} video.`);
  } catch (error) {
    setStatus(error.message || 'Có lỗi xảy ra khi gọi API.', true);
    emptyEl.style.display = 'block';
    downloadAllBtn.disabled = true;
    downloadCaptionsBtn.disabled = true;
    pushHubBtn.disabled = true;
  } finally {
    submitBtn.disabled = false;
  }
});

downloadAllBtn.addEventListener('click', async () => {
  if (!currentItems.length) {
    setStatus('Chưa có video để tải.', true);
    return;
  }

  downloadAllBtn.disabled = true;
  const oldText = downloadAllBtn.textContent;
  downloadAllBtn.textContent = 'Đang tải...';
  let success = 0;

  try {
    for (let i = 0; i < currentItems.length; i += 1) {
      const item = currentItems[i];
      setStatus(`Đang tải ${i + 1}/${currentItems.length}: ${item.title || `Reel #${i + 1}`}`);

      try {
        await triggerSingleDownload(item, item.title || `reel-${i + 1}`);
        success += 1;
      } catch (error) {
        setStatus(`Lỗi video ${i + 1}: ${error.message}`, true);
      }

      await new Promise((resolve) => setTimeout(resolve, 300));
    }

    if (success === currentItems.length) {
      setStatus(`Đã bắt đầu tải tất cả ${success} video.`);
    } else {
      setStatus(`Đã bắt đầu tải ${success}/${currentItems.length} video. Một số video lỗi.`, true);
    }
  } finally {
    downloadAllBtn.disabled = false;
    downloadAllBtn.textContent = oldText;
  }
});

downloadCaptionsBtn.addEventListener('click', async () => {
  if (!currentItems.length) {
    setStatus('Chưa có video để xuất captions.', true);
    return;
  }

  downloadCaptionsBtn.disabled = true;
  const oldText = downloadCaptionsBtn.textContent;
  downloadCaptionsBtn.textContent = 'Đang tạo file...';

  try {
    const urls = currentItems.map((item) => item.url).filter((url) => url);
    const cookie = getCookieValue();
    const response = await fetch('/api/v1/video/facebook/reels/captions-excel', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ urls, cookie }),
    });

    if (!response.ok) {
      let errorMessage = `Không thể tạo file Excel (${response.status}).`;
      try {
        const payload = await response.json();
        if (payload && payload.message) {
          errorMessage = payload.message;
        }
      } catch (error) {
      }
      throw new Error(errorMessage);
    }

    const blob = await response.blob();
    const blobUrl = URL.createObjectURL(blob);

    try {
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `facebook-reels-captions-${Date.now()}.xlsx`;
      a.rel = 'noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } finally {
      URL.revokeObjectURL(blobUrl);
    }

    setStatus(`Đã xuất file captions cho ${urls.length} video.`);
  } catch (error) {
    setStatus(error.message || 'Không thể tải file captions.', true);
  } finally {
    downloadCaptionsBtn.disabled = false;
    downloadCaptionsBtn.textContent = oldText;
  }
});

pushHubBtn.addEventListener('click', () => {
  if (!currentItems.length) {
    setStatus('Chưa có video để đẩy lên server.', true);
    return;
  }

  hubAuthInput.value = '';
  hubAuthPanel.style.display = 'block';
  hubAuthInput.focus();
});

hubAuthCancelBtn.addEventListener('click', () => {
  hubAuthPanel.style.display = 'none';
  hubAuthInput.value = '';
});

hubAuthSubmitBtn.addEventListener('click', async () => {
  if (!currentItems.length) {
    setStatus('Chưa có video để đẩy lên server.', true);
    return;
  }

  const authorization = normalizeBearerToken(hubAuthInput.value);
  if (!authorization) {
    setStatus('Bạn cần nhập token Authorization.', true);
    return;
  }

  const cookie = getCookieValue();

  pushHubBtn.disabled = true;
  hubAuthSubmitBtn.disabled = true;
  hubAuthCancelBtn.disabled = true;
  const oldPushText = pushHubBtn.textContent;
  const oldSubmitText = hubAuthSubmitBtn.textContent;
  pushHubBtn.textContent = 'Đang đẩy...';
  hubAuthSubmitBtn.textContent = 'Đang xử lý...';
  setStatus(`Đang đẩy ${currentItems.length} video lên Video Hub...`);

  try {
    const payload = await fetchJson('/api/v1/video/facebook/reels/push-video-hub', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        authorization,
        cookie,
        profileUrl: profileInput.value.trim(),
        videos: currentItems.map((item) => ({
          url: item.url,
          title: item.title || '',
          thumbnail: item.thumbnail || '',
        })),
      }),
    });

    const data = payload && payload.data ? payload.data : {};
    const successItems = Array.isArray(data.success) ? data.success : [];
    const failedItems = Array.isArray(data.failed) ? data.failed : [];
    const skippedItems = Array.isArray(data.skipped) ? data.skipped : [];

    if (successItems.length === currentItems.length && failedItems.length === 0 && skippedItems.length === 0) {
      setStatus(`Đẩy thành công ${successItems.length}/${currentItems.length} video.`);
    } else {
      setStatus(
        `Đẩy xong: thành công ${successItems.length}, bỏ qua ${skippedItems.length}, lỗi ${failedItems.length}.`,
        failedItems.length > 0
      );
    }

    const successLines = successItems.length
      ? successItems.map((item) => `- [OK] #${item.index} ${item.url || ''}`).join('\n')
      : '- Chưa có video nào thành công';
    const failedLines = failedItems.length
      ? failedItems.map((item) => `- [FAIL] #${item.index} ${item.url || ''} | ${item.stage ? `[${item.stage}] ` : ''}${item.message || 'Lỗi không xác định'}`).join('\n')
      : '- Không có lỗi';
    const skippedLines = skippedItems.length
      ? skippedItems.map((item) => `- [SKIP] #${item.index} ${item.source_url || ''} | ${item.reason || 'already_uploaded'}`).join('\n')
      : '- Không có video bị bỏ qua';

    window.alert(
      `Kết quả đẩy Video Hub\n\n` +
      `Thành công: ${successItems.length}\n` +
      `Bỏ qua: ${skippedItems.length}\n` +
      `Thất bại: ${failedItems.length}\n\n` +
      `Danh sách thành công:\n${successLines}\n\n` +
      `Danh sách bỏ qua:\n${skippedLines}\n\n` +
      `Danh sách thất bại:\n${failedLines}`
    );

    hubAuthPanel.style.display = 'none';
    hubAuthInput.value = '';
  } catch (error) {
    setStatus(error.message || 'Không thể đẩy video lên Video Hub.', true);
  } finally {
    pushHubBtn.disabled = currentItems.length === 0;
    hubAuthSubmitBtn.disabled = false;
    hubAuthCancelBtn.disabled = false;
    pushHubBtn.textContent = oldPushText;
    hubAuthSubmitBtn.textContent = oldSubmitText;
  }
});
