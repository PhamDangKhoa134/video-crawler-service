const url = 'http://localhost:3000/api/v1/video/metadata';
const data = { url: 'https://www.tiktok.com/@user3630436371346/video/7616315419929873685' };

fetch(url, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
  },
  body: JSON.stringify(data),
})
  .then(res => res.json())
  .then(json => {
    console.log("=== METADATA TEST TIKTOK ===");
    console.log(JSON.stringify(json, null, 2));
  })
  .catch(err => console.error(err));
