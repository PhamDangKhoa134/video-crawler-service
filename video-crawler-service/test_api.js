const url = 'http://localhost:3000/api/v1/video/metadata';
const data = { url: 'https://www.youtube.com/watch?v=jNQXAC9IVRw' };

fetch(url, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
  },
  body: JSON.stringify(data),
})
  .then(res => res.json())
  .then(json => {
    console.log("=== METADATA TEST ===");
    console.log(JSON.stringify(json, null, 2).substring(0, 500) + '... (truncated)');
  })
  .catch(err => console.error(err));

const url2 = 'http://localhost:3000/api/v1/video/download';
fetch(url2, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
  },
  body: JSON.stringify(data),
})
  .then(res => res.json())
  .then(json => {
    console.log("=== DOWNLOAD TEST ===");
    console.log(JSON.stringify(json, null, 2).substring(0, 500) + '... (truncated)');
  })
  .catch(err => console.error(err));
